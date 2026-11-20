/**
 * HTML email for new contact-form messages.
 * Gmail-safe: table layout, inline styles only, no external CSS/fonts/images, dark-mode friendly colors.
 */

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Input = { name: string; email: string; message: string; when: string; site: string; type?: string };

export function contactEmailHtml({ name, email, message, when, site, type = "" }: Input) {
  const n = esc(name);
  const e = esc(email);
  const initial = esc(name.trim().charAt(0).toUpperCase() || "?");
  const words = message.trim().split(/\s+/).length;
  const preview = esc(message.replace(/\s+/g, " ").slice(0, 110));
  const reply = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Re: your message on ${site}`)}`;
  const body = esc(message).replace(/\n/g, "<br>");

  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const mono = "'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>New message from ${n}</title>
</head>
<body style="margin:0;padding:0;background:#f2f2ee;">
<!-- inbox preview text -->
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preview}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f2ee;">
<tr><td align="center" style="padding:32px 12px;">

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">

    <!-- brand row -->
    <tr><td style="padding:0 4px 14px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="width:34px;height:34px;background:#d4ff3f;border-radius:9px;text-align:center;vertical-align:middle;font:800 15px/34px ${font};color:#0a0a0b;letter-spacing:-.5px;">SI</td>
        <td style="padding-left:10px;font:600 15px ${font};color:#0a0a0b;">Sakebul <span style="font-style:italic;font-weight:400;font-family:Georgia,serif;color:#5b6b00;">Islam</span></td>
      </tr></table>
    </td></tr>

    <!-- hero card -->
    <tr><td style="background:#0a0a0b;border-radius:18px 18px 0 0;padding:30px 32px 26px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td>
          <span style="display:inline-block;background:#d4ff3f;color:#0a0a0b;font:700 11px ${mono};letter-spacing:1.5px;padding:5px 10px;border-radius:6px;">● NEW MESSAGE</span>
          <h1 style="margin:16px 0 0;font:600 26px/1.2 ${font};color:#f4f3ee;letter-spacing:-.5px;">
            Someone wants to <span style="font-family:Georgia,serif;font-style:italic;font-weight:400;color:#d4ff3f;">build something.</span>
          </h1>
          <p style="margin:10px 0 0;font:13px ${mono};color:#8b8b91;letter-spacing:.5px;">${esc(when)} · DHAKA</p>
        </td>
      </tr></table>
    </td></tr>

    <!-- sender -->
    <tr><td style="background:#ffffff;padding:26px 32px 6px;border-left:1px solid #e7e7e2;border-right:1px solid #e7e7e2;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="52" style="vertical-align:top;">
          <div style="width:48px;height:48px;border-radius:50%;background:#d4ff3f;background-image:linear-gradient(135deg,#d4ff3f,#a99bff);text-align:center;font:700 20px/48px ${font};color:#0a0a0b;">${initial}</div>
        </td>
        <td style="padding-left:14px;vertical-align:middle;">
          <p style="margin:0;font:600 17px ${font};color:#0a0a0b;">${n}</p>
          <a href="mailto:${esc(encodeURIComponent(email).replace(/%40/g, "@"))}" style="font:14px ${font};color:#4d5d00;text-decoration:none;">${e}</a>
          ${type ? `<div style="margin-top:6px;"><span style="display:inline-block;background:#0a0a0b;color:#d4ff3f;font:600 11px ${mono};letter-spacing:1px;padding:4px 9px;border-radius:5px;">${esc(type.toUpperCase())}</span></div>` : ""}
        </td>
      </tr></table>
    </td></tr>

    <!-- message -->
    <tr><td style="background:#ffffff;padding:18px 32px 8px;border-left:1px solid #e7e7e2;border-right:1px solid #e7e7e2;">
      <p style="margin:0 0 10px;font:600 11px ${mono};letter-spacing:1.5px;color:#9a9a9f;">MESSAGE · ${words} WORD${words === 1 ? "" : "S"}</p>
      <div style="background:#fafaf7;border:1px solid #ecece6;border-left:4px solid #d4ff3f;border-radius:10px;padding:18px 20px;font:15px/1.7 ${font};color:#1a1a1d;">${body}</div>
    </td></tr>

    <!-- actions -->
    <tr><td style="background:#ffffff;padding:22px 32px 30px;border-left:1px solid #e7e7e2;border-right:1px solid #e7e7e2;border-bottom:1px solid #e7e7e2;border-radius:0 0 18px 18px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="background:#0a0a0b;border-radius:999px;">
          <a href="${reply}" style="display:inline-block;padding:13px 24px;font:600 14px ${font};color:#d4ff3f;text-decoration:none;">Reply to ${n} &rarr;</a>
        </td>
        <td style="width:10px;"></td>
        <td style="border:1px solid #d9d9d3;border-radius:999px;">
          <a href="https://${site}" style="display:inline-block;padding:12px 20px;font:500 14px ${font};color:#0a0a0b;text-decoration:none;">Open site</a>
        </td>
      </tr></table>
      <p style="margin:16px 0 0;font:13px ${font};color:#8b8b91;">Tip: just hit <b>Reply</b> in Gmail — it goes straight to ${n}.</p>
    </td></tr>

    <!-- footer -->
    <tr><td style="padding:18px 8px 0;text-align:center;font:12px ${font};color:#9a9a9f;">
      Sent from the contact form on <a href="https://${site}" style="color:#6b6b70;">${esc(site)}</a><br>
      You're receiving this because you own this portfolio.
    </td></tr>

  </table>
</td></tr>
</table>
</body>
</html>`;
}
