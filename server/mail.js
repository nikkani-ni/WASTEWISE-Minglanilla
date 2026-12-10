/* [FILE] Gmail verification email.
   [ADJUST] Subject and message text — sendOtpEmail
   Address and app password live in server/.env
   Full map: ADJUST.txt */
require("dotenv").config({ path: require("path").join(__dirname, ".env") });
const nodemailer = require("nodemailer");

const user = process.env.GMAIL_USER || "";
const pass = process.env.GMAIL_APP_PASSWORD || "";
const showDevCode = String(process.env.MAIL_DEV_SHOW_CODE || "").toLowerCase() === "true";

function isMailConfigured() {
  return Boolean(user && pass);
}

function createTransport() {
  if (!isMailConfigured()) return null;
  return nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass }
  });
}

async function sendOtpEmail(toEmail, code, fullName) {
  const subject = "WASTEWISE verification code";
  const text =
    "Hi " + (fullName || "there") + ",\n\n" +
    "Your WASTEWISE verification code is: " + code + "\n\n" +
    "This code expires in 10 minutes.\n" +
    "If you did not create an account, ignore this email.\n\n" +
    "— WASTEWISE Minglanilla";

  const html =
    '<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#F6FAF5;color:#294B3E">' +
    '<div style="background:#526B43;color:#F0E6CE;padding:16px 20px;border-radius:12px 12px 0 0;font-weight:700">WASTEWISE</div>' +
    '<div style="background:#fff;border:1px solid #C6D7C9;border-top:0;padding:24px;border-radius:0 0 12px 12px">' +
    "<p>Hi <b>" + (fullName || "there") + "</b>,</p>" +
    "<p>Use this code to finish creating your account:</p>" +
    '<p style="font-size:32px;letter-spacing:8px;font-weight:800;color:#526B43;margin:20px 0">' + code + "</p>" +
    "<p style=\"color:#5E7A6B;font-size:14px\">Expires in 10 minutes. Do not share this code.</p>" +
    "</div></div>";

  const transporter = createTransport();
  if (!transporter) {
    const err = new Error("Gmail is not configured. Add GMAIL_USER and GMAIL_APP_PASSWORD in server/.env");
    err.code = "MAIL_NOT_CONFIGURED";
    throw err;
  }

  await transporter.sendMail({
    from: '"WASTEWISE" <' + user + ">",
    to: toEmail,
    subject,
    text,
    html
  });

  return { sent: true, showDevCode: showDevCode };
}

module.exports = {
  isMailConfigured,
  sendOtpEmail,
  showDevCode,
  mailFrom: user
};
