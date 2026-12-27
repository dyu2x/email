import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer/index.js";
import { simpleParser } from "mailparser";
import sanitizeHtml from "sanitize-html";

const imapConfig = (user, pass) => ({
  host:process.env.IMAP_HOST || "imap.purelymail.com",
  port:Number(process.env.IMAP_PORT || 993), secure:true,
  auth:{user,pass}, logger:false, tls:{rejectUnauthorized:true}
});
export async function verifyMailbox(email,password) {
  const client = new ImapFlow(imapConfig(email,password));
  try { await client.connect(); await client.logout(); return true; }
  catch { try { await client.logout(); } catch {} return false; }
}
export async function withImap(email,password,fn) {
  const client = new ImapFlow(imapConfig(email,password));
  await client.connect();
  try { return await fn(client); } finally { try { await client.logout(); } catch {} }
}
export async function parseMessage(source) {
  const parsed = await simpleParser(source);
  return {
    text: parsed.text || "",
    html: parsed.html ? sanitizeHtml(String(parsed.html), {
      allowedTags: ["p","br","div","span","b","strong","i","em","u","s","blockquote","pre","code","ul","ol","li","table","thead","tbody","tr","td","th","h1","h2","h3","h4","hr","a","img"],
      allowedAttributes: { a:["href","title"], img:["src","alt","width","height","data-remote-src"], td:["colspan","rowspan"], th:["colspan","rowspan"] },
      allowedSchemes:["http","https","mailto","cid"],
      transformTags:{ img:(tagName, attribs)=>{const {src,...rest}=attribs;return {tagName:"img",attribs:{...rest,"data-remote-src":src||""}}}, a:(tagName,attribs)=>({tagName:"a",attribs:{...attribs,target:"_blank",rel:"noopener noreferrer"}}) },
      disallowedTagsMode:"discard"
    }) : "",
    attachments: (parsed.attachments || []).map((a,index)=>({
      index, filename:a.filename || `attachment-${index+1}`,
      contentType:a.contentType || "application/octet-stream",
      size:a.size || a.content?.length || 0,
      contentId:a.cid || null,
      disposition:a.contentDisposition || "attachment"
    }))
  };
}
export async function getMessageAttachment(email,password,folder,uid,index) {
  return withImap(email,password,async c=>{
    const lock=await c.getMailboxLock(folder);
    try {
      const m=await c.fetchOne(uid,{uid:true,source:true},{uid:true});
      if(!m) throw new Error("Message not found.");
      const parsed=await simpleParser(m.source);
      const a=parsed.attachments?.[index];
      if(!a) throw new Error("Attachment not found.");
      return {filename:a.filename || `attachment-${index+1}`,contentType:a.contentType || "application/octet-stream",content:a.content};
    } finally { lock.release(); }
  });
}
export async function sendMail(email,password,{to,cc,bcc,subject,text,html,attachments=[]}) {
  const transporter = nodemailer.createTransport({
    host:process.env.SMTP_HOST || "smtp.purelymail.com",
    port:Number(process.env.SMTP_PORT || 465), secure:true,
    auth:{user:email,pass:password}, tls:{rejectUnauthorized:true}
  });
  const message = {from:email,to,cc,bcc,subject,text,html,attachments};
  // Build the MIME source once so the exact message submitted through SMTP can
  // also be appended to the provider's IMAP Sent mailbox.
  const raw = await new MailComposer(message).compile().build();
  const info = await transporter.sendMail(message);
  try {
    await withImap(email,password,async client => {
      const boxes = await client.list();
      let sent = boxes.find(box => String(box.specialUse || "").toLowerCase() === "\\sent");
      if (!sent) sent = boxes.find(box => /^(sent|sent items|sent mail)$/i.test(box.name || box.path));
      if (!sent) {
        const path = "Sent";
        const existing = boxes.find(box => box.path === path);
        if (existing) sent = existing;
        else {
          await client.mailboxCreate(path);
          sent = {path};
        }
      }
      // ImapFlow's append() third argument is the flags array itself
      // (not an object containing a `flags` property).
      const appendResult = await client.append(sent.path, raw, ["\\Seen","\\Sent"]);
      if (!appendResult) throw new Error(`IMAP APPEND returned no confirmation for ${sent.path}`);
      info.sentCopySaved = true;
      info.sentFolder = sent.path;
      console.log(`Sent copy saved to IMAP mailbox "${sent.path}" for ${email}.`);
    });
  } catch (error) {
    // SMTP has already accepted the message. Do not report the whole send as
    // failed (which could cause a duplicate retry); expose the copy failure.
    info.sentCopySaved = false;
    info.sentCopyError = String(error.message || error).slice(0,300);
    console.error("Email sent, but saving its Sent copy failed:", info.sentCopyError);
  }
  return info;
}
