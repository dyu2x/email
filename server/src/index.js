import "express-async-errors";
import "dotenv/config";
import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import morgan from "morgan";
import multer from "multer";
import bcrypt from "bcryptjs";
import path from "node:path";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { basename } from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { pool, initDb, audit } from "./db.js";
import { pm, listUsers, listRoutes, emailParts } from "./purelymail.js";
import { verifyMailbox, withImap, sendMail, parseMessage, getMessageAttachment } from "./mail.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const credentialKeyHex = process.env.CREDENTIAL_ENCRYPTION_KEY || "";
if (!/^[a-f0-9]{64}$/i.test(credentialKeyHex)) {
  throw new Error("CREDENTIAL_ENCRYPTION_KEY must be a 64-character hex key. Generate with: openssl rand -hex 32");
}
const credentialKey = Buffer.from(credentialKeyHex, "hex");
function encryptCredential(value) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", credentialKey, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}
function decryptCredential(value) {
  const raw = Buffer.from(value, "base64"), iv = raw.subarray(0,12), tag = raw.subarray(12,28), body = raw.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", credentialKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}
const PgSession = connectPgSimple(session);
const port = Number(process.env.PORT || 3000);
app.set("trust proxy", Number(process.env.TRUST_PROXY || 1));
app.use(helmet({contentSecurityPolicy:{directives:{
  defaultSrc:["'self'"], scriptSrc:["'self'"], styleSrc:["'self'","'unsafe-inline'"],
  imgSrc:["'self'","data:","https:","http:"], connectSrc:["'self'"], objectSrc:["'none'"],
  frameAncestors:["'none'"], upgradeInsecureRequests: process.env.NODE_ENV==="production" ? [] : null
}}}));
app.use(express.json({limit:"1mb"}));
app.use(express.urlencoded({extended:false,limit:"1mb"}));
app.use(morgan("combined"));
app.use(session({
  store:new PgSession({pool,tableName:"session",createTableIfMissing:true}),
  secret:process.env.SESSION_SECRET || "CHANGE-ME-BEFORE-DEPLOYMENT",
  resave:false,saveUninitialized:false,
  cookie:{httpOnly:true,sameSite:"strict",secure:process.env.SESSION_SECURE!=="false",maxAge:Number(process.env.SESSION_MAX_AGE_HOURS||12)*3600000}
}));
app.use(express.static(path.join(__dirname,"../public")));
app.use("/branding",express.static("/app/branding"));

const logoUpload = multer({
  storage:multer.memoryStorage(), limits:{fileSize:2*1024*1024},
  fileFilter:(req,file,cb)=>{
    const ext=path.extname(file.originalname||"").toLowerCase();
    const allowed=[".png",".jpg",".jpeg",".webp"];
    const mimeAllowed=["image/png","image/jpeg","image/jpg","image/webp","application/octet-stream",""];
    if(!allowed.includes(ext) || !mimeAllowed.includes(file.mimetype)) return cb(new Error("Choose a PNG, JPG or WEBP image (maximum 2 MB)."));
    cb(null,true);
  }
});
const mailUpload = multer({
  storage:multer.memoryStorage(),
  limits:{fileSize:20*1024*1024,files:10}
});
const loginLimiter = rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:true,legacyHeaders:false});
const requireAuth=(req,res,next)=>req.session.user?next():res.status(401).json({error:"Please sign in again."});
const requireAdmin=(req,res,next)=>req.session.user && ["admin","superadmin"].includes(req.session.user.role)?next():res.status(403).json({error:"Administrator access required."});
const requireSuper=(req,res,next)=>req.session.user?.role==="superadmin"?next():res.status(403).json({error:"Super Admin access required."});
const csrf=(req,res,next)=>{
  const origin=req.get("origin");
  if(origin && process.env.APP_URL && new URL(origin).host!==new URL(process.env.APP_URL).host) return res.status(403).json({error:"Origin check failed."});
  next();
};
app.use("/api",csrf);

app.get("/api/health",async(req,res)=>{
  try { await pool.query("SELECT 1"); res.json({ok:true,app:"Mesina Farms Webmail",version:"1.4.1"}); }
  catch { res.status(503).json({ok:false}); }
});
app.get("/api/branding",async(req,res)=>{
  const rows=await pool.query("SELECT key,value FROM app_settings");
  const s=Object.fromEntries(rows.rows.map(x=>[x.key,x.value]));
  res.json({name:s.brand_name||process.env.BRAND_NAME||"Mesina Farms Webmail",primary:/^#[0-9a-f]{6}$/i.test(s.brand_primary||"")?s.brand_primary:(process.env.BRAND_PRIMARY||"#146c5b"),accent:/^#[0-9a-f]{6}$/i.test(s.brand_accent||"")?s.brand_accent:(process.env.BRAND_ACCENT||"#e3a62f"),logo:s.brand_logo||""});
});
app.post("/api/login",loginLimiter,async(req,res)=>{
  const email=String(req.body.email||"").trim().toLowerCase(), password=String(req.body.password||"");
  if(!email || !password || !email.includes("@")) return res.status(400).json({error:"Email and password are required."});
  const valid=await verifyMailbox(email,password);
  if(!valid) return res.status(401).json({error:"Email or password is incorrect, or Purelymail IMAP is unreachable."});
  const {rows}=await pool.query("SELECT role,display_name,theme,signature FROM user_profiles WHERE email=$1",[email]);
  const role=rows[0]?.role || (email===(process.env.BOOTSTRAP_ADMIN_EMAIL||"").trim().toLowerCase()?"superadmin":"user");
  await new Promise((resolve,reject)=>req.session.regenerate(err=>err?reject(err):resolve()));
  req.session.user={email,role,displayName:rows[0]?.display_name||email.split("@")[0],theme:rows[0]?.theme||"light",signature:rows[0]?.signature||""};
  req.session.mailPasswordEnc=encryptCredential(password);
  // Retain only an authenticated, encrypted credential so the server can enforce
  // the 25-day Trash retention policy even when the user is signed out.
  await pool.query(`INSERT INTO mailbox_credentials(email,password_enc) VALUES($1,$2)
    ON CONFLICT(email) DO UPDATE SET password_enc=$2,updated_at=now()`,[email,req.session.mailPasswordEnc]);
  res.json({user:req.session.user});
});
app.post("/api/logout",requireAuth,(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/me",requireAuth,(req,res)=>res.json({user:req.session.user}));

app.post("/api/password/change",requireAuth,async(req,res)=>{
  const {currentPassword,newPassword,confirmPassword}=req.body;
  if(!currentPassword || !newPassword || newPassword!==confirmPassword) return res.status(400).json({error:"Complete all password fields and make sure they match."});
  if(newPassword.length<14 || !/^[\x21-\x7E]+$/.test(newPassword)) return res.status(400).json({error:"Use at least 14 printable ASCII characters. Spaces are not accepted."});
  const email=req.session.user.email;
  if(!(await verifyMailbox(email,currentPassword))) return res.status(401).json({error:"Current mailbox password is incorrect."});
  await pm("modifyUser",{userName:email,newPassword});
  await pool.query("UPDATE mailbox_credentials SET password_enc=$2,updated_at=now() WHERE email=$1",[email,encryptCredential(newPassword)]);
  await audit(email,"mailbox.password.changed",email);
  req.session.destroy(()=>{});
  res.json({ok:true,message:"Mailbox password updated in Purelymail. Sign in again with your new password."});
});
app.post("/api/admin/password-reset",requireAdmin,async(req,res)=>{
  const email=String(req.body.email||"").trim().toLowerCase(), password=String(req.body.newPassword||"");
  if(!email.includes("@")||password.length<14||!/^[\x21-\x7E]+$/.test(password)) return res.status(400).json({error:"Provide a valid mailbox and a password of at least 14 ASCII characters."});
  await pm("modifyUser",{userName:email,newPassword:password});
  // The administrator cannot recover the user's new credential; wait for the
  // mailbox owner to sign in and refresh the encrypted scheduler credential.
  await pool.query("DELETE FROM mailbox_credentials WHERE email=$1",[email]);
  await audit(req.session.user.email,"mailbox.password.admin_reset",email);
  res.json({ok:true,message:"Mailbox password reset in Purelymail."});
});
app.get("/api/admin/users",requireAdmin,async(req,res)=>{
  const users=await listUsers(); res.json({users});
});
app.post("/api/admin/users",requireAdmin,async(req,res)=>{
  const email=String(req.body.email||"").trim().toLowerCase(), password=String(req.body.password||"");
  const {local,domain}=emailParts(email);
  if(password.length<14 || !/^[\x21-\x7E]+$/.test(password)) return res.status(400).json({error:"Mailbox password must be at least 14 printable ASCII characters."});
  await pm("createUser",{userName:local,domainName:domain,password,enablePasswordReset:true,enableSearchIndexing:true,sendWelcomeEmail:false});
  await pool.query("INSERT INTO user_profiles(email,display_name,role) VALUES($1,$2,'user') ON CONFLICT(email) DO NOTHING",[email,req.body.displayName||local]);
  await audit(req.session.user.email,"mailbox.created",email);
  res.json({ok:true,message:"Mailbox created in Purelymail.",email});
});
app.delete("/api/admin/users/:email",requireAdmin,async(req,res)=>{
  const email=decodeURIComponent(req.params.email).toLowerCase();
  if(email===req.session.user.email) return res.status(400).json({error:"You cannot delete the mailbox currently used for this administrator session."});
  if(String(req.body.confirmEmail||"").toLowerCase()!==email) return res.status(400).json({error:"Type the full mailbox address to confirm deletion."});
  await pm("deleteUser",{userName:email});
  await pool.query("DELETE FROM user_profiles WHERE email=$1",[email]);
  await pool.query("DELETE FROM mailbox_credentials WHERE email=$1",[email]);
  await pool.query("DELETE FROM mail_trash_items WHERE email=$1",[email]);
  await pool.query("DELETE FROM mailbox_rules WHERE email=$1",[email]);
  await pool.query("DELETE FROM mailbox_rule_state WHERE email=$1",[email]);
  await audit(req.session.user.email,"mailbox.deleted",email,{confirmation:email});
  res.json({ok:true,message:"Mailbox permanently deleted in Purelymail."});
});
app.get("/api/admin/aliases",requireAdmin,async(req,res)=>res.json({aliases:await listRoutes()}));
app.post("/api/admin/aliases",requireAdmin,async(req,res)=>{
  const domain=String(req.body.domain||"").toLowerCase(), alias=String(req.body.alias||"").toLowerCase(), targets=String(req.body.targets||"").split(",").map(x=>x.trim()).filter(Boolean);
  if(!domain || !/^[a-z0-9.-]+$/.test(domain)||!alias||! /^[a-z0-9._+-]+$/.test(alias)||!targets.length||targets.some(x=>!x.includes("@"))) return res.status(400).json({error:"Enter a valid domain, alias local-part and one or more destination email addresses."});
  await pm("createRoutingRule",{domainName:domain,prefix:false,matchUser:alias,targetAddresses:targets});
  await audit(req.session.user.email,"alias.created",`${alias}@${domain}`,{targets});
  res.json({ok:true,message:"Alias routing rule created in Purelymail."});
});
app.delete("/api/admin/aliases",requireAdmin,async(req,res)=>{
  const {domain,alias}=req.body;
  if(!domain||!alias) return res.status(400).json({error:"Alias and domain are required."});
  await pm("deleteRoutingRule",{domainName:domain,prefix:false,matchUser:alias});
  await audit(req.session.user.email,"alias.deleted",`${alias}@${domain}`);
  res.json({ok:true,message:"Alias routing rule deleted."});
});

// Trash management. Deleted messages are moved to the mailbox's IMAP Trash folder.
const TRASH_RETENTION_DAYS = 25;
async function findTrashFolder(client) {
  const boxes=await client.list();
  let trash=boxes.find(b=>String(b.specialUse||"").toLowerCase()==="\\trash") || boxes.find(b=>/^(trash|deleted items)$/i.test(b.name||b.path));
  if(!trash) {
    await client.mailboxCreate("Trash");
    const refreshed=await client.list(); trash=refreshed.find(box=>/^(trash|deleted items)$/i.test(box.name||box.path));
  }
  if(!trash) throw new Error("Could not locate or create the mailbox Trash folder.");
  return trash.path;
}
async function findTrashUidByMessageId(client, trashPath, messageId, internalDate=null) {
  if(!messageId) return null;
  const lock=await client.getMailboxLock(trashPath);
  try {
    const uids=await client.search({header:{"message-id":messageId}},{uid:true});
    if(!uids || !uids.length) return null;
    for (const uid of uids) {
      const m=await client.fetchOne(uid,{uid:true,envelope:true,internalDate:true},{uid:true});
      if(m && (m.envelope?.messageId||"")===messageId) {
        if(!internalDate || !m.internalDate || Math.abs(new Date(m.internalDate).getTime()-new Date(internalDate).getTime())<=5000) return uid;
      }
    }
    return null;
  } finally { lock.release(); }
}
app.post("/api/mail/messages/:uid/trash",requireAuth,async(req,res)=>{
  const uid=Number(req.params.uid), sourceFolder=String(req.body.folder||"INBOX");
  if(!Number.isSafeInteger(uid)||uid<1) return res.status(400).json({error:"Invalid message reference."});
  const email=req.session.user.email, password=decryptCredential(req.session.mailPasswordEnc);
  if(sourceFolder.toLowerCase()==="trash") return res.status(400).json({error:"This message is already in Trash."});
  const result=await withImap(email,password,async c=>{
    const sourceLock=await c.getMailboxLock(sourceFolder);
    let message, moved, trashPath;
    try {
      message=await c.fetchOne(uid,{uid:true,envelope:true,internalDate:true,size:true},{uid:true});
      if(!message) throw new Error("Message not found; refresh the mailbox and try again.");
      trashPath=await findTrashFolder(c);
      moved=await c.messageMove(uid,trashPath,{uid:true});
    } finally { sourceLock.release(); }
    let newUid=moved?.uidMap?.get?.(uid) ?? moved?.uidMap?.get?.(String(uid)) ?? null;
    const trashLock=await c.getMailboxLock(trashPath);
    let uidValidity;
    try { uidValidity=String(c.mailbox?.uidValidity||""); }
    finally { trashLock.release(); }
    if(!newUid) newUid=await findTrashUidByMessageId(c,trashPath,message.envelope?.messageId||"",message.internalDate);
    if(!newUid) throw new Error("Message was moved to Trash, but its new IMAP UID could not be confirmed. It will remain in Trash; contact support before manually emptying it.");
    try {
      const {rows}=await pool.query(`INSERT INTO mail_trash_items(email,trash_uidvalidity,trash_uid,message_id,subject,original_folder,internal_date)
        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(email,trash_uidvalidity,trash_uid) DO UPDATE SET trashed_at=now(),original_folder=EXCLUDED.original_folder RETURNING trashed_at`,
        [email,uidValidity,String(newUid),message.envelope?.messageId||"",message.envelope?.subject||"",sourceFolder,message.internalDate||null]);
      return {uid:newUid,trashedAt:rows[0].trashed_at};
    } catch(dbError) {
      try { await c.messageMove(newUid,sourceFolder,{uid:true}); }
      catch(rollbackError) { throw new Error(`Message moved to Trash, but its retention record could not be saved and automatic deletion is not scheduled. Restore it manually. Database error: ${dbError.message}; recovery error: ${rollbackError.message}`); }
      throw dbError;
    }
  });
  await audit(email,"mail.message.trashed",String(uid),{sourceFolder,trashUid:result.uid,retentionDays:TRASH_RETENTION_DAYS});
  res.json({ok:true,message:"Message moved to Trash. It will be permanently deleted after 25 days unless restored.",...result});
});
app.post("/api/mail/trash/:uid/restore",requireAuth,async(req,res)=>{
  const uid=Number(req.params.uid); if(!Number.isSafeInteger(uid)||uid<1) return res.status(400).json({error:"Invalid Trash message reference."});
  const email=req.session.user.email, requestedValidity=String(req.body.uidValidity||"");
  const {rows}=await pool.query(
    "SELECT * FROM mail_trash_items WHERE email=$1 AND trash_uid=$2 AND ($3='' OR trash_uidvalidity=$3) ORDER BY trashed_at DESC LIMIT 1",
    [email,uid,requestedValidity]
  );
  const record=rows[0]||null;
  await withImap(email,decryptCredential(req.session.mailPasswordEnc),async c=>{
    const trashPath=await findTrashFolder(c), lock=await c.getMailboxLock(trashPath);
    let currentValidity, actualUid=uid;
    try { currentValidity=String(c.mailbox?.uidValidity||""); }
    finally { lock.release(); }
    if(record && currentValidity!==record.trash_uidvalidity) {
      actualUid=await findTrashUidByMessageId(c,trashPath,record.message_id,record.internal_date);
      if(!actualUid) throw new Error("Could not safely identify this message in Trash after mailbox synchronization. It has not been moved.");
    } else if(!record && requestedValidity && currentValidity!==requestedValidity) {
      throw new Error("The Trash mailbox changed since this message was loaded. Refresh Trash and try again.");
    }
    const moveLock=await c.getMailboxLock(trashPath);
    try { await c.messageMove(actualUid,record?.original_folder||"INBOX",{uid:true}); }
    finally { moveLock.release(); }
  });
  if(record) await pool.query("DELETE FROM mail_trash_items WHERE id=$1",[record.id]);
  await audit(email,"mail.message.restored",String(uid),{folder:record?.original_folder||"INBOX",legacyTrashItem:!record});
  res.json({ok:true,message:"Message restored."});
});
app.delete("/api/mail/trash/:uid",requireAuth,async(req,res)=>{
  const uid=Number(req.params.uid); if(!Number.isSafeInteger(uid)||uid<1) return res.status(400).json({error:"Invalid Trash message reference."});
  if(req.body.confirm!==true) return res.status(400).json({error:"Explicit confirmation is required for permanent deletion."});
  const email=req.session.user.email, requestedValidity=String(req.body.uidValidity||"");
  if(!requestedValidity) return res.status(400).json({error:"Refresh Trash and try again before permanently deleting this message."});
  const {rows}=await pool.query(
    "SELECT * FROM mail_trash_items WHERE email=$1 AND trash_uid=$2 AND trash_uidvalidity=$3 ORDER BY trashed_at DESC LIMIT 1",
    [email,uid,requestedValidity]
  );
  const record=rows[0]||null;
  await withImap(email,decryptCredential(req.session.mailPasswordEnc),async c=>{
    const trashPath=await findTrashFolder(c), lock=await c.getMailboxLock(trashPath);
    try {
      const currentValidity=String(c.mailbox?.uidValidity||"");
      let actualUid=uid;
      if(currentValidity!==requestedValidity) {
        if(!record) throw new Error("The Trash mailbox changed since this message was loaded. Refresh Trash and try again.");
        actualUid=await findTrashUidByMessageId(c,trashPath,record.message_id,record.internal_date);
        if(!actualUid) throw new Error("Could not safely identify this message after mailbox synchronization. It has not been deleted.");
      }
      const m=await c.fetchOne(actualUid,{uid:true},{uid:true});
      if(!m) throw new Error("Message not found in Trash. Refresh and try again.");
      await c.messageDelete(actualUid,{uid:true});
    } finally { lock.release(); }
  });
  if(record) await pool.query("DELETE FROM mail_trash_items WHERE id=$1",[record.id]);
  await audit(email,"mail.message.permanently_deleted",String(uid),{manual:true});
  res.json({ok:true,message:"Message permanently deleted."});
});
app.delete("/api/mail/trash",requireAuth,async(req,res)=>{
  if(req.body.confirm!=="EMPTY") return res.status(400).json({error:"Type EMPTY to confirm permanent deletion of all Trash messages."});
  const email=req.session.user.email;
  const count=await withImap(email,decryptCredential(req.session.mailPasswordEnc),async c=>{
    const trashPath=await findTrashFolder(c), lock=await c.getMailboxLock(trashPath);
    try { const uids=await c.search({all:true},{uid:true}); if(uids?.length) await c.messageDelete(uids,{uid:true}); return uids?.length||0; }
    finally { lock.release(); }
  });
  await pool.query("DELETE FROM mail_trash_items WHERE email=$1",[email]);
  await audit(email,"mail.trash.emptied",email,{count});
  res.json({ok:true,count,message:`Permanently deleted ${count} message(s) from Trash.`});
});

// Message actions used by the right-click menu and toolbar.
app.post("/api/mail/message/:uid/action",requireAuth,async(req,res)=>{
  const uid=Number(req.params.uid), source=String(req.body.folder||"INBOX"), action=String(req.body.action||"");
  if(!Number.isSafeInteger(uid)||uid<1) return res.status(400).json({error:"Invalid message reference."});
  const allowed=new Set(["archive","move","junk","not_junk","mark_read","mark_unread","star","unstar"]);
  if(!allowed.has(action)) return res.status(400).json({error:"Unsupported message action."});
  const email=req.session.user.email;
  const result=await withImap(email,decryptCredential(req.session.mailPasswordEnc),async c=>{
    const lock=await c.getMailboxLock(source);
    try {
      const msg=await c.fetchOne(uid,{uid:true,envelope:true},{uid:true});
      if(!msg) throw new Error("Message not found. Refresh the mailbox and try again.");
      if(action==="mark_read") await c.messageFlagsAdd(uid,["\\Seen"],{uid:true});
      else if(action==="mark_unread") await c.messageFlagsRemove(uid,["\\Seen"],{uid:true});
      else if(action==="star") await c.messageFlagsAdd(uid,["\\Flagged"],{uid:true});
      else if(action==="unstar") await c.messageFlagsRemove(uid,["\\Flagged"],{uid:true});
      else {
        const boxes=await c.list();
        let destination="";
        if(action==="move") {
          destination=String(req.body.destination||"").trim();
          if(!destination||destination.length>200||/[\r\n]/.test(destination)) throw new Error("Choose a valid destination folder.");
          if(!boxes.some(b=>b.path===destination)) throw new Error("Destination folder does not exist. Refresh the folder list.");
        } else if(action==="archive") {
          const box=boxes.find(b=>String(b.specialUse||"").toLowerCase()==="\\archive")||boxes.find(b=>/^(archive|all mail)$/i.test(b.name||b.path));
          destination=box?.path||"Archive";
          if(!box) await c.mailboxCreate(destination);
        } else if(action==="not_junk") {
          destination="INBOX";
        } else {
          const box=boxes.find(b=>String(b.specialUse||"").toLowerCase()==="\\junk")||boxes.find(b=>/^(junk|spam)$/i.test(b.name||b.path));
          destination=box?.path||"Junk";
          if(!box) await c.mailboxCreate(destination);
        }
        await c.messageMove(uid,destination,{uid:true});
      }
      return {destination:action==="move"?String(req.body.destination||""):action==="archive"?"Archive":action==="junk"?"Junk":action==="not_junk"?"INBOX":""};
    } finally { lock.release(); }
  });
  await audit(email,`mail.message.${action}`,String(uid),{folder:source,destination:result.destination||undefined});
  res.json({ok:true,message:({archive:"Message archived.",move:"Message moved.",junk:"Message moved to Junk.",not_junk:"Message marked as not junk.",mark_read:"Message marked as read.",mark_unread:"Message marked as unread.",star:"Message starred.",unstar:"Star removed."})[action]});
});

app.get("/api/mail/folders",requireAuth,async(req,res)=>{
  const folders=await withImap(req.session.user.email,decryptCredential(req.session.mailPasswordEnc),async c=>{
    const boxes=await c.list(); return boxes.map(box=>({path:box.path,name:box.name,delimiter:box.delimiter,specialUse:box.specialUse||null}));
  }); res.json({folders});
});
app.get("/api/mail/messages",requireAuth,async(req,res)=>{
  const folder=String(req.query.folder||"INBOX");
  const page=Math.max(1,Math.min(100000,Number.parseInt(req.query.page||"1",10)||1));
  const limit=Math.max(10,Math.min(100,Number.parseInt(req.query.limit||"30",10)||30));
  const search=String(req.query.search||"").trim().slice(0,200);
  const advanced={from:String(req.query.from||"").trim().slice(0,200),to:String(req.query.to||"").trim().slice(0,200),subject:String(req.query.subject||"").trim().slice(0,200),after:String(req.query.after||""),before:String(req.query.before||""),unread:req.query.unread==="true",flagged:req.query.flagged==="true"};
  const hasAdvanced=Object.values(advanced).some(v=>v===true||typeof v==="string"&&v.length>0);
  const result=await withImap(req.session.user.email,decryptCredential(req.session.mailPasswordEnc),async c=>{
    const lock=await c.getMailboxLock(folder);
    try {
      const status=await c.status(folder,{messages:true,unseen:true});
      const total=status.messages||0;
      const currentPage=search?page:Math.min(page,Math.max(1,Math.ceil(total/limit)));
      let uids=[];
      const out=[];
      const fields={uid:true,envelope:true,flags:true,internalDate:true,bodyStructure:true};
      if(search||hasAdvanced){
        const criteria=[];
        if(search) criteria.push({from:search},{to:search},{subject:search},{body:search});
        if(advanced.from) criteria.push({from:advanced.from});
        if(advanced.to) criteria.push({to:advanced.to});
        if(advanced.subject) criteria.push({subject:advanced.subject});
        if(advanced.after && !Number.isNaN(Date.parse(advanced.after))) criteria.push({since:new Date(advanced.after)});
        if(advanced.before && !Number.isNaN(Date.parse(advanced.before))) criteria.push({before:new Date(advanced.before)});
        if(advanced.unread) criteria.push({seen:false});
        if(advanced.flagged) criteria.push({flagged:true});
        const sets=[];
        for(const criterion of criteria){const found=await c.search(criterion,{uid:true});sets.push(new Set(found||[]));}
        if(sets.length){let matches=sets[0];if(search){const searchSets=sets.slice(0,4);matches=new Set([...searchSets[0]].filter(uid=>searchSets.some(set=>set.has(uid))));}for(const set of sets.slice(search?4:0))matches=new Set([...matches].filter(uid=>set.has(uid)));uids=[...matches].sort((a,b)=>a-b).slice(-500);}
        if(uids.length) for await (const m of c.fetch(uids,fields,{uid:true})) out.push({uid:m.uid,subject:m.envelope?.subject||"(no subject)",from:m.envelope?.from?.map(a=>`${a.name||""} <${a.address||""}>`).join(", ")||"",to:m.envelope?.to?.map(a=>a.address).join(", ")||"",date:m.internalDate,seen:m.flags?.has("\\Seen")||false,flagged:m.flags?.has("\\Flagged")||false,messageId:m.envelope?.messageId||"",inReplyTo:m.envelope?.inReplyTo||""});
      } else if(total){
        const end=Math.max(1,total-(currentPage-1)*limit), begin=Math.max(1,end-limit+1);
        if(end>=begin) for await (const m of c.fetch(`${begin}:${end}`,fields)) out.push({uid:m.uid,subject:m.envelope?.subject||"(no subject)",from:m.envelope?.from?.map(a=>`${a.name||""} <${a.address||""}>`).join(", ")||"",to:m.envelope?.to?.map(a=>a.address).join(", ")||"",date:m.internalDate,seen:m.flags?.has("\\Seen")||false,flagged:m.flags?.has("\\Flagged")||false,messageId:m.envelope?.messageId||"",inReplyTo:m.envelope?.inReplyTo||""});
      }
      out.sort((a,b)=>new Date(b.date)-new Date(a.date));
      if(String(folder).toLowerCase()==="trash" && out.length) {
        const validity=String(c.mailbox?.uidValidity||"");
        const ids=out.map(m=>m.uid);
        const tr=await pool.query("SELECT trash_uid,trashed_at FROM mail_trash_items WHERE email=$1 AND trash_uidvalidity=$2 AND trash_uid=ANY($3::bigint[])",[req.session.user.email,validity,ids]);
        const meta=new Map(tr.rows.map(x=>[String(x.trash_uid),x.trashed_at]));
        out.forEach(m=>{m.trashedAt=meta.get(String(m.uid))||null;m.expiresAt=m.trashedAt?new Date(new Date(m.trashedAt).getTime()+TRASH_RETENTION_DAYS*86400000).toISOString():null;});
      }
      return {messages:out,total:search?uids.length:total,unseen:status.unseen||0,page:currentPage,limit,hasMore:!(search||hasAdvanced) && (currentPage*limit<total)};
    } finally { lock.release(); }
  });
  res.json(result);
});
app.post("/api/mail/folders",requireAuth,async(req,res)=>{
  const name=String(req.body.name||"").trim();
  if(!name||name.length>80||/[\r\n]/.test(name)) return res.status(400).json({error:"Enter a valid folder name (1–80 characters)."});
  await withImap(req.session.user.email,decryptCredential(req.session.mailPasswordEnc),c=>c.mailboxCreate(name));
  await audit(req.session.user.email,"mail.folder.created",name); res.json({ok:true,message:"Folder created."});
});
app.delete("/api/mail/folders",requireAuth,async(req,res)=>{
  const name=String(req.body.name||"");
  if(!name||["INBOX","Sent","Drafts","Trash","Junk"].includes(name)) return res.status(400).json({error:"This system folder cannot be removed."});
  await withImap(req.session.user.email,decryptCredential(req.session.mailPasswordEnc),c=>c.mailboxDelete(name));
  await audit(req.session.user.email,"mail.folder.deleted",name); res.json({ok:true,message:"Folder deleted."});
});
app.get("/api/mail/templates",requireAuth,async(req,res)=>{
  const {rows}=await pool.query("SELECT id,name,subject,body FROM mail_templates WHERE email=$1 ORDER BY name",[req.session.user.email]); res.json({templates:rows});
});
app.post("/api/mail/templates",requireAuth,async(req,res)=>{
  const name=String(req.body.name||"").trim().slice(0,80), subject=String(req.body.subject||"").slice(0,200), body=String(req.body.body||"").slice(0,20000);
  if(!name||!body) return res.status(400).json({error:"Template name and message are required."});
  const {rows}=await pool.query("INSERT INTO mail_templates(email,name,subject,body) VALUES($1,$2,$3,$4) RETURNING id,name,subject,body",[req.session.user.email,name,subject,body]); await audit(req.session.user.email,"mail.template.created",name); res.json({template:rows[0]});
});
app.delete("/api/mail/templates/:id",requireAuth,async(req,res)=>{await pool.query("DELETE FROM mail_templates WHERE email=$1 AND id=$2",[req.session.user.email,req.params.id]);res.json({ok:true});});
app.get("/api/mail/message/:uid",requireAuth,async(req,res)=>{
  const folder=String(req.query.folder||"INBOX"), uid=Number(req.params.uid);
  const message=await withImap(req.session.user.email,decryptCredential(req.session.mailPasswordEnc),async c=>{
    const lock=await c.getMailboxLock(folder);
    try {
      const m=await c.fetchOne(uid,{uid:true,envelope:true,source:true,flags:true},{uid:true});
      if(!m) throw new Error("Message not found.");
      const parsed=await parseMessage(m.source);
      return {uid,subject:m.envelope?.subject||"",from:m.envelope?.from?.map(a=>a.address).join(",")||"",to:m.envelope?.to?.map(a=>a.address).join(",")||"",date:m.envelope?.date,text:parsed.text,html:parsed.html,attachments:parsed.attachments,messageId:m.envelope?.messageId||"",inReplyTo:m.envelope?.inReplyTo||"",uidValidity:String(c.mailbox?.uidValidity||"")};
    } finally {lock.release();}
  });
  if(folder.toLowerCase()==="trash") {
    const {rows}=await pool.query("SELECT trashed_at FROM mail_trash_items WHERE email=$1 AND trash_uidvalidity=$2 AND trash_uid=$3 ORDER BY trashed_at DESC LIMIT 1",[req.session.user.email,message.uidValidity,uid]);
    message.trashedAt=rows[0]?.trashed_at||null;
  }
  res.json({message});
});
app.post("/api/mail/send",requireAuth,mailUpload.array("attachments",10),async(req,res)=>{
  const {to,cc,bcc,subject,text,html}=req.body;
  if(!to||!subject) return res.status(400).json({error:"Recipient and subject are required."});
  const files=req.files||[];
  if(files.reduce((n,f)=>n+f.size,0)>25*1024*1024) return res.status(400).json({error:"Combined attachment size must be 25 MB or less."});
  const attachments=files.map(f=>({filename:basename(f.originalname),contentType:f.mimetype,contentBase64:f.buffer.toString("base64")}));
  const delaySeconds=Math.max(5,Math.min(60,Number(process.env.UNDO_SEND_SECONDS||10)));
  const sendAt=new Date(Date.now()+delaySeconds*1000);
  const {rows}=await pool.query(`INSERT INTO scheduled_emails(email,password_enc,recipients,cc,bcc,subject,text_body,html_body,attachments,send_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,send_at`,
    [req.session.user.email,req.session.mailPasswordEnc,String(to).slice(0,2000),String(cc||"").slice(0,2000),String(bcc||"").slice(0,2000),String(subject).slice(0,200),String(text||"").slice(0,50000),String(html||"").slice(0,50000),JSON.stringify(attachments),sendAt]);
  await audit(req.session.user.email,"mail.undo_send.queued",String(rows[0].id),{delaySeconds,attachmentCount:attachments.length});
  res.json({ok:true,message:`Email queued. You have ${delaySeconds} seconds to undo sending.`,undoId:rows[0].id,undoUntil:rows[0].send_at,delaySeconds});
});
app.get("/api/mail/message/:uid/attachment/:index",requireAuth,async(req,res)=>{
  const uid=Number(req.params.uid), index=Number(req.params.index), folder=String(req.query.folder||"INBOX");
  if(!Number.isSafeInteger(uid)||uid<1||!Number.isInteger(index)||index<0) return res.status(400).json({error:"Invalid attachment reference."});
  const a=await getMessageAttachment(req.session.user.email,decryptCredential(req.session.mailPasswordEnc),folder,uid,index);
  const safe=a.filename.replace(/[\\r\\n"]/g,"_");
  res.setHeader("Content-Type",a.contentType);
  const previewable=["image/png","image/jpeg","image/gif","image/webp","application/pdf"].includes(a.contentType);
  res.setHeader("Content-Disposition",`${previewable?"inline":"attachment"}; filename="${safe}"`);
  res.setHeader("X-Content-Type-Options","nosniff");
  res.send(a.content);
});
app.post("/api/profile",requireAuth,async(req,res)=>{
  const {displayName,signature,theme}=req.body;
  await pool.query(`INSERT INTO user_profiles(email,display_name,signature,theme) VALUES($1,$2,$3,$4)
    ON CONFLICT(email) DO UPDATE SET display_name=$2,signature=$3,theme=$4,updated_at=now()`,
    [req.session.user.email,String(displayName||"").slice(0,120),String(signature||"").slice(0,5000),theme==="dark"?"dark":"light"]);
  Object.assign(req.session.user,{displayName,signature,theme});
  res.json({ok:true});
});
// Shared company directory: contacts are visible to all authenticated employees.
const canManageDirectory = (req,res,next) => ["manager","admin","superadmin"].includes(req.session.user?.role) ? next() : res.status(403).json({error:"Manager or administrator access required."});
app.get("/api/contacts",requireAuth,async(req,res)=>{
  const q=String(req.query.q||"").trim().slice(0,120);
  const {rows}=await pool.query(`SELECT c.id,c.display_name,c.email,c.company,c.phone,c.notes,c.department_id,d.name AS department
    FROM shared_contacts c LEFT JOIN departments d ON d.id=c.department_id
    WHERE $1='' OR c.display_name ILIKE '%'||$1||'%' OR c.email ILIKE '%'||$1||'%' OR c.company ILIKE '%'||$1||'%'
    ORDER BY lower(c.display_name) LIMIT 300`,[q]);
  res.json({contacts:rows});
});
app.post("/api/contacts",requireAuth,canManageDirectory,async(req,res)=>{
  const displayName=String(req.body.displayName||"").trim().slice(0,120), email=String(req.body.email||"").trim().toLowerCase();
  if(!displayName||!/^[-+.%a-z0-9_]+@[-.a-z0-9]+\.[a-z]{2,}$/i.test(email)) return res.status(400).json({error:"Enter a contact name and valid email address."});
  const departmentId=req.body.departmentId?Number(req.body.departmentId):null;
  const {rows}=await pool.query(`INSERT INTO shared_contacts(display_name,email,company,phone,department_id,notes,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[displayName,email,String(req.body.company||"").slice(0,120),String(req.body.phone||"").slice(0,60),departmentId,String(req.body.notes||"").slice(0,1000),req.session.user.email]);
  await audit(req.session.user.email,"contact.created",email); res.json({contact:rows[0]});
});
app.put("/api/contacts/:id",requireAuth,canManageDirectory,async(req,res)=>{
  const id=Number(req.params.id), displayName=String(req.body.displayName||"").trim().slice(0,120), email=String(req.body.email||"").trim().toLowerCase();
  if(!Number.isSafeInteger(id)||id<1||!displayName||!/^[-+.%a-z0-9_]+@[-.a-z0-9]+\.[a-z]{2,}$/i.test(email)) return res.status(400).json({error:"Enter a valid contact."});
  const {rows}=await pool.query(`UPDATE shared_contacts SET display_name=$2,email=$3,company=$4,phone=$5,department_id=$6,notes=$7,updated_at=now() WHERE id=$1 RETURNING *`,[id,displayName,email,String(req.body.company||"").slice(0,120),String(req.body.phone||"").slice(0,60),req.body.departmentId?Number(req.body.departmentId):null,String(req.body.notes||"").slice(0,1000)]);
  if(!rows[0]) return res.status(404).json({error:"Contact not found."}); await audit(req.session.user.email,"contact.updated",email); res.json({contact:rows[0]});
});
app.delete("/api/contacts/:id",requireAuth,canManageDirectory,async(req,res)=>{const id=Number(req.params.id);const r=await pool.query("DELETE FROM shared_contacts WHERE id=$1",[id]);if(!r.rowCount)return res.status(404).json({error:"Contact not found."});await audit(req.session.user.email,"contact.deleted",String(id));res.json({ok:true});});
app.get("/api/departments",requireAuth,async(req,res)=>{const {rows}=await pool.query("SELECT id,name FROM departments ORDER BY name");res.json({departments:rows});});
app.post("/api/admin/departments",requireAdmin,async(req,res)=>{const name=String(req.body.name||"").trim().slice(0,80);if(!name)return res.status(400).json({error:"Department name is required."});const {rows}=await pool.query("INSERT INTO departments(name) VALUES($1) ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name RETURNING id,name",[name]);await audit(req.session.user.email,"department.created",name);res.json({department:rows[0]});});
app.delete("/api/admin/departments/:id",requireAdmin,async(req,res)=>{const id=Number(req.params.id);const r=await pool.query("DELETE FROM departments WHERE id=$1",[id]);if(!r.rowCount)return res.status(404).json({error:"Department not found."});await audit(req.session.user.email,"department.deleted",String(id));res.json({ok:true});});
app.get("/api/admin/profiles",requireAdmin,async(req,res)=>{const {rows}=await pool.query("SELECT email,display_name,role,department_id FROM user_profiles ORDER BY email");res.json({users:rows});});
app.put("/api/admin/profiles/:email",requireSuper,async(req,res)=>{const email=decodeURIComponent(req.params.email).toLowerCase(),role=String(req.body.role||"user"),departmentId=req.body.departmentId?Number(req.body.departmentId):null;if(!["user","manager","admin","superadmin"].includes(role))return res.status(400).json({error:"Invalid role."});if(email===req.session.user.email&&role!=="superadmin")return res.status(400).json({error:"You cannot remove your own Super Admin role."});const {rows}=await pool.query("UPDATE user_profiles SET role=$2,department_id=$3,updated_at=now() WHERE email=$1 RETURNING email,role,department_id",[email,role,departmentId]);if(!rows[0])return res.status(404).json({error:"User profile not found. The user must sign in at least once."});await audit(req.session.user.email,"user.permissions.updated",email,{role,departmentId});res.json({user:rows[0]});});
// Mail rules are applied by a background worker to new messages in INBOX.
app.get("/api/mail/rules",requireAuth,async(req,res)=>{const {rows}=await pool.query("SELECT id,name,match_field,match_value,action,action_value,enabled,priority FROM mailbox_rules WHERE email=$1 ORDER BY priority,id",[req.session.user.email]);res.json({rules:rows});});
app.post("/api/mail/rules",requireAuth,async(req,res)=>{
  const name=String(req.body.name||"").trim().slice(0,80),field=String(req.body.matchField||""),value=String(req.body.matchValue||"").trim().slice(0,200),action=String(req.body.action||""),actionValue=String(req.body.actionValue||"").trim().slice(0,160);
  if(!name||!value||!['from','subject','to'].includes(field)||!['mark_read','star','move'].includes(action)||(action==='move'&&!actionValue))return res.status(400).json({error:"Complete the rule name, match condition and action."});
  if(action==='move') await withImap(req.session.user.email,decryptCredential(req.session.mailPasswordEnc),async c=>{const boxes=await c.list();if(!boxes.some(b=>b.path===actionValue))throw new Error("Destination folder does not exist.");});
  await withImap(req.session.user.email,decryptCredential(req.session.mailPasswordEnc),async c=>{const lock=await c.getMailboxLock("INBOX");try{await pool.query("INSERT INTO mailbox_rule_state(email,uidvalidity,last_uid) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING",[req.session.user.email,String(c.mailbox?.uidValidity||""),Math.max(0,Number(c.mailbox?.uidNext||1)-1)]);}finally{lock.release();}});
  const {rows}=await pool.query("INSERT INTO mailbox_rules(email,name,match_field,match_value,action,action_value) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,name,match_field,match_value,action,action_value,enabled,priority",[req.session.user.email,name,field,value,action,actionValue]);await audit(req.session.user.email,"mail.rule.created",name);res.json({rule:rows[0]});
});
app.patch("/api/mail/rules/:id",requireAuth,async(req,res)=>{const enabled=!!req.body.enabled;const {rows}=await pool.query("UPDATE mailbox_rules SET enabled=$3 WHERE id=$1 AND email=$2 RETURNING id,enabled",[Number(req.params.id),req.session.user.email,enabled]);if(!rows[0])return res.status(404).json({error:"Rule not found."});await audit(req.session.user.email,"mail.rule.toggled",req.params.id,{enabled});res.json({rule:rows[0]});});
app.delete("/api/mail/rules/:id",requireAuth,async(req,res)=>{const r=await pool.query("DELETE FROM mailbox_rules WHERE id=$1 AND email=$2",[Number(req.params.id),req.session.user.email]);if(!r.rowCount)return res.status(404).json({error:"Rule not found."});await audit(req.session.user.email,"mail.rule.deleted",req.params.id);res.json({ok:true});});
// Scheduled messages are sent by this app worker using the encrypted mailbox credential captured at scheduling time.
app.get("/api/mail/scheduled",requireAuth,async(req,res)=>{const {rows}=await pool.query("SELECT id,recipients,subject,send_at,status,last_error,created_at,sent_at FROM scheduled_emails WHERE email=$1 ORDER BY send_at DESC LIMIT 100",[req.session.user.email]);res.json({scheduled:rows});});
app.post("/api/mail/scheduled",requireAuth,async(req,res)=>{const {to,cc,bcc,subject,text,html,sendAt}=req.body;const date=new Date(sendAt);if(!to||!subject||!sendAt||!Number.isFinite(date.getTime())||date.getTime()<Date.now()+60000||date.getTime()>Date.now()+90*86400000)return res.status(400).json({error:"Provide recipients, subject and a send time at least one minute and no more than 90 days ahead."});const {rows}=await pool.query(`INSERT INTO scheduled_emails(email,password_enc,recipients,cc,bcc,subject,text_body,html_body,send_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,recipients,subject,send_at,status`,[req.session.user.email,req.session.mailPasswordEnc,String(to).slice(0,2000),String(cc||"").slice(0,2000),String(bcc||"").slice(0,2000),String(subject).slice(0,200),String(text||"").slice(0,50000),String(html||"").slice(0,50000),date]);await audit(req.session.user.email,"mail.scheduled",String(rows[0].id),{sendAt:date.toISOString()});res.json({scheduled:rows[0]});});
app.delete("/api/mail/scheduled/:id",requireAuth,async(req,res)=>{const r=await pool.query("UPDATE scheduled_emails SET status='cancelled',password_enc='',attachments='[]'::jsonb WHERE id=$1 AND email=$2 AND status='queued'",[Number(req.params.id),req.session.user.email]);if(!r.rowCount)return res.status(409).json({error:"This message is no longer queued and cannot be cancelled."});await audit(req.session.user.email,"mail.scheduled.cancelled",req.params.id);res.json({ok:true});});

app.get("/api/admin/audit",requireAdmin,async(req,res)=>{
  const {rows}=await pool.query("SELECT actor,action,target,details,created_at FROM audit_logs ORDER BY id DESC LIMIT 200");
  res.json({logs:rows});
});
app.put("/api/admin/branding",requireSuper,async(req,res)=>{
  const primary=String(req.body.primary||"#146c5b"), accent=String(req.body.accent||"#e3a62f");
  if(!/^#[0-9a-f]{6}$/i.test(primary)||!/^#[0-9a-f]{6}$/i.test(accent)) return res.status(400).json({error:"Colors must use six-digit HEX values, such as #176b57."});
  const vals={brand_name:String(req.body.name||"Mesina Farms Webmail").slice(0,80),brand_primary:primary,brand_accent:accent};
  for(const [key,value] of Object.entries(vals)) await pool.query("INSERT INTO app_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=$2",[key,value]);
  await audit(req.session.user.email,"branding.updated","global",vals);
  res.json({ok:true});
});
app.post("/api/admin/branding/logo",requireSuper,logoUpload.single("logo"),async(req,res)=>{
  if(!req.file) return res.status(400).json({error:"Choose a PNG, JPG or WEBP image (maximum 2 MB)."});
  const b=req.file.buffer;
  let ext=null;
  if(b.length>8 && b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) ext="png";
  else if(b[0]===0xff && b[1]===0xd8 && b[2]===0xff) ext="jpg";
  else if(b.toString("ascii",0,4)==="RIFF" && b.toString("ascii",8,12)==="WEBP") ext="webp";
  if(!ext) return res.status(400).json({error:"The selected file is not a valid PNG, JPG or WEBP image."});
  const filename=`brand-${randomBytes(12).toString("hex")}.${ext}`;
  await fs.promises.writeFile(`/app/branding/${filename}`,b,{flag:"wx"});
  const logo=`/branding/${filename}`;
  await pool.query("INSERT INTO app_settings(key,value) VALUES('brand_logo',$1) ON CONFLICT(key) DO UPDATE SET value=$1",[logo]);
  await audit(req.session.user.email,"branding.logo.updated","global",{filename});
  res.json({ok:true,logo});
});

app.use((err,req,res,next)=>{
  console.error(err);
  if(err instanceof multer.MulterError){
    const message=err.code==="LIMIT_FILE_SIZE"?"Logo exceeds the 2 MB upload limit.":(err.message||"Upload limit reached; reduce the number or size of files.");
    return res.status(400).json({error:message});
  }
  const msg=process.env.NODE_ENV==="production"?"The request could not be completed. Check server logs.":err.message;
  res.status(500).json({error:msg});
});
await initDb();
async function dispatchScheduledEmails(){
  let job;
  try {
    const client=await pool.connect();
    try { await client.query("BEGIN"); const q=await client.query("SELECT * FROM scheduled_emails WHERE status='queued' AND send_at<=now() ORDER BY send_at FOR UPDATE SKIP LOCKED LIMIT 1"); job=q.rows[0]; if(job) await client.query("UPDATE scheduled_emails SET status='processing' WHERE id=$1",[job.id]); await client.query("COMMIT"); }
    catch(e){await client.query("ROLLBACK");throw e;} finally{client.release();}
    if(!job)return;
    try { await sendMail(job.email,decryptCredential(job.password_enc),{to:job.recipients,cc:job.cc,bcc:job.bcc,subject:job.subject,text:job.text_body,html:job.html_body,attachments:(job.attachments||[]).map(a=>({filename:a.filename,contentType:a.contentType,content:Buffer.from(a.contentBase64,"base64")}))}); await pool.query("UPDATE scheduled_emails SET status='sent',sent_at=now(),password_enc='',attachments='[]'::jsonb WHERE id=$1",[job.id]); await audit(job.email,"mail.scheduled.sent",String(job.id)); }
    catch(e){await pool.query("UPDATE scheduled_emails SET status='failed',last_error=$2,password_enc='',attachments='[]'::jsonb WHERE id=$1",[job.id,String(e.message||e).slice(0,500)]);await audit(job.email,"mail.scheduled.failed",String(job.id));}
  } catch(e){console.error("Scheduled mail worker error:",e.message);}
}
setInterval(dispatchScheduledEmails,15000).unref();
let mailRulesWorkerRunning=false;
async function applyMailboxRules() {
  if(mailRulesWorkerRunning) return; mailRulesWorkerRunning=true;
  try {
    const {rows:mailboxes}=await pool.query(`SELECT c.email,c.password_enc FROM mailbox_credentials c WHERE EXISTS(SELECT 1 FROM mailbox_rules r WHERE r.email=c.email AND r.enabled=true) ORDER BY c.email`);
    for(const box of mailboxes) {
      try {
        const {rows:rules}=await pool.query("SELECT * FROM mailbox_rules WHERE email=$1 AND enabled=true ORDER BY priority,id",[box.email]);
        if(!rules.length) continue;
        await withImap(box.email,decryptCredential(box.password_enc),async c=>{
          const lock=await c.getMailboxLock("INBOX");
          try {
            const uidValidity=String(c.mailbox?.uidValidity||""), uidNext=Number(c.mailbox?.uidNext||1);
            const stateQ=await pool.query("SELECT uidvalidity,last_uid FROM mailbox_rule_state WHERE email=$1",[box.email]);
            let lastUid=Number(stateQ.rows[0]?.last_uid||0);
            if(!stateQ.rows[0] || stateQ.rows[0].uidvalidity!==uidValidity) {
              lastUid=Math.max(0,uidNext-1);
              await pool.query("INSERT INTO mailbox_rule_state(email,uidvalidity,last_uid) VALUES($1,$2,$3) ON CONFLICT(email) DO UPDATE SET uidvalidity=$2,last_uid=$3,updated_at=now()",[box.email,uidValidity,lastUid]);
              return;
            }
            const uids=await c.search({uid:`${lastUid+1}:*`},{uid:true});
            const recent=(uids||[]).filter(x=>x>=lastUid+1).slice(0,1000);
            if(!recent.length) return;
            let processedUid=lastUid;
            for await(const msg of c.fetch(recent,{uid:true,envelope:true,flags:true},{uid:true})) {
              const from=(msg.envelope?.from||[]).map(a=>a.address||"").join(", ").toLowerCase();
              const to=(msg.envelope?.to||[]).map(a=>a.address||"").join(", ").toLowerCase();
              const subject=String(msg.envelope?.subject||"").toLowerCase();
              let moved=false;
              for(const rule of rules) {
                const hay=rule.match_field==="from"?from:rule.match_field==="to"?to:subject;
                if(!hay.includes(String(rule.match_value).toLowerCase())) continue;
                if(rule.action==="move") { await c.messageMove(msg.uid,String(rule.action_value),{uid:true}); moved=true; }
                else if(rule.action==="mark_read" && !msg.flags?.has("\\Seen")) await c.messageFlagsAdd(msg.uid,["\\Seen"],{uid:true});
                else if(rule.action==="star" && !msg.flags?.has("\\Flagged")) await c.messageFlagsAdd(msg.uid,["\\Flagged"],{uid:true});
                if(moved) break;
              }
              processedUid=Math.max(processedUid,Number(msg.uid)||0);
            }
            await pool.query("UPDATE mailbox_rule_state SET last_uid=$2,updated_at=now() WHERE email=$1",[box.email,processedUid]);
          } finally { lock.release(); }
        });
      } catch(e) { console.error(`Mailbox rules worker failed for ${box.email}:`,e.message); }
    }
  } catch(e) { console.error("Mailbox rules worker error:",e.message); }
  finally { mailRulesWorkerRunning=false; }
}
setTimeout(applyMailboxRules,90000).unref();
setInterval(applyMailboxRules,5*60*1000).unref();

let trashWorkerRunning=false;
async function purgeExpiredTrash() {
  if(trashWorkerRunning) return; trashWorkerRunning=true;
  try {
    const {rows:mailboxes}=await pool.query("SELECT email,password_enc FROM mailbox_credentials ORDER BY email");
    for(const box of mailboxes) {
      try {
        const password=decryptCredential(box.password_enc);
        const removed=await withImap(box.email,password,async c=>{
          const trashPath=await findTrashFolder(c), lock=await c.getMailboxLock(trashPath);
          let validity;
          try { validity=String(c.mailbox?.uidValidity||""); }
          finally { lock.release(); }
          const {rows:expired}=await pool.query(`SELECT * FROM mail_trash_items WHERE email=$1 AND trashed_at<=now()-($2 * interval '1 day') ORDER BY trashed_at LIMIT 100`,[box.email,TRASH_RETENTION_DAYS]);
          let count=0;
          for(const item of expired) {
            try {
              let targetUid=Number(item.trash_uid);
              if(validity!==item.trash_uidvalidity) {
                targetUid=await findTrashUidByMessageId(c,trashPath,item.message_id,item.internal_date);
                if(!targetUid) { console.warn(`Trash retention: could not safely match expired message ${item.id} for ${box.email}; leaving it untouched.`); continue; }
              }
              const itemLock=await c.getMailboxLock(trashPath);
              try { const found=await c.fetchOne(targetUid,{uid:true},{uid:true}); if(found) await c.messageDelete(targetUid,{uid:true}); }
              finally { itemLock.release(); }
              await pool.query("DELETE FROM mail_trash_items WHERE id=$1",[item.id]);
              await audit(box.email,"mail.message.auto_permanently_deleted",String(item.trash_uid),{trashedAt:item.trashed_at,retentionDays:TRASH_RETENTION_DAYS});
              count++;
            } catch(e) { console.error(`Trash retention item ${item.id} failed for ${box.email}:`,e.message); }
          }
          return count;
        });
        if(removed) console.log(`Trash retention: permanently deleted ${removed} expired message(s) for ${box.email}.`);
      } catch(e) { console.error(`Trash retention worker failed for ${box.email}:`,e.message); }
    }
  } catch(e) { console.error("Trash retention worker error:",e.message); }
  finally { trashWorkerRunning=false; }
}
setTimeout(purgeExpiredTrash,60000).unref();
setInterval(purgeExpiredTrash,6*60*60*1000).unref();
// Report bind-mount permission problems clearly at startup instead of failing only on upload.
for (const dir of ["/app/branding", "/app/uploads"]) {
  try {
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.access(dir, fs.constants.W_OK);
    console.log(`Storage directory writable: ${dir}`);
  } catch (err) {
    console.error(`Storage directory is not writable: ${dir}. Run scripts/fix-permissions.sh on the host.`, err.message);
  }
}
app.listen(port,"0.0.0.0",()=>console.log(`Mesina Farms Webmail listening on ${port} (v1.4.1)`));
