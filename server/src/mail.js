import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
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
  return transporter.sendMail({from:email,to,cc,bcc,subject,text,html,attachments});
}
