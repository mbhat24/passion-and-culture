const PUBLIC_SITE_URL = (process.env.PUBLIC_SITE_URL || "https://mbhat24.github.io/passion-and-culture").replace(/\/$/, "");
const ADMIN_URL = (process.env.ADMIN_URL || `${PUBLIC_SITE_URL}`).replace(/\/$/, "");
const ORDER_NOTIFICATION_EMAIL = process.env.ORDER_NOTIFICATION_EMAIL || "mbhat648@gmail.com";

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      default: return "&#39;";
    }
  });
}

function formatINR(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

function orderLinesHtml(order) {
  return (order.items || [])
    .map(
      (item) =>
        `<tr><td style="padding:6px 0;color:#1c1720">${escapeHtml(item.name)} × ${item.qty}</td><td style="padding:6px 0;text-align:right;color:#1c1720">${formatINR(item.lineTotal)}</td></tr>`
    )
    .join("");
}

function orderSummaryHtml(order) {
  return `
    <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:14px">
      ${orderLinesHtml(order)}
      <tr><td style="padding:6px 0;color:#6f6272">Subtotal</td><td style="padding:6px 0;text-align:right;color:#6f6272">${formatINR(order.subtotal)}</td></tr>
      <tr><td style="padding:6px 0;color:#6f6272">Shipping</td><td style="padding:6px 0;text-align:right;color:#6f6272">${order.shipping === 0 ? "Free" : formatINR(order.shipping)}</td></tr>
      <tr><td style="padding:10px 0 0;border-top:1px solid #e6ded0;font-weight:700;color:#1a0f22">Total</td><td style="padding:10px 0 0;border-top:1px solid #e6ded0;text-align:right;font-weight:700;color:#1a0f22">${formatINR(order.total)}</td></tr>
    </table>
  `;
}

function shell(title, body) {
  return `
    <div style="background:#fbf4e4;padding:28px 16px;font-family:Arial,Helvetica,sans-serif">
      <div style="max-width:620px;margin:0 auto;background:#fff9ee;border:1px solid #e6ded0;border-radius:14px;overflow:hidden">
        <div style="background:#1a0f22;padding:22px 26px;color:#fbf4e4">
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:700">Passion <span style="color:#f4b63f">&amp;</span> Culture</div>
          <div style="font-size:10px;letter-spacing:1.6px;text-transform:uppercase;color:#f4b63f;margin-top:4px">Wild passion. Living culture.</div>
        </div>
        <div style="padding:26px">
          <h1 style="font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.15;color:#1a0f22;margin:0 0 14px">${escapeHtml(title)}</h1>
          ${body}
        </div>
        <div style="padding:16px 26px;border-top:1px solid #e6ded0;font-size:11px;line-height:1.6;color:#6f6272">
          Passion &amp; Culture · Sirsi, Uttara Kannada, Karnataka · <a href="${escapeHtml(PUBLIC_SITE_URL)}" style="color:#7a234b">${escapeHtml(PUBLIC_SITE_URL.replace(/^https?:\/\//, ""))}</a><br>
          Keep refrigerated. May contain trace alcohol from natural fermentation. Not recommended for children, pregnant or breastfeeding women, or anyone advised to avoid fermented foods.
        </div>
      </div>
    </div>
  `;
}

async function sendEmail({ to, subject, html, text }) {
  if (!to) return { skipped: true, reason: "No recipient" };
  if (process.env.RESEND_API_KEY && process.env.ORDER_EMAIL_FROM) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: process.env.ORDER_EMAIL_FROM,
          to: [to],
          subject,
          html,
          text
        })
      });
      if (!response.ok) {
        const body = await response.text();
        console.error("Email provider error:", response.status, body.slice(0, 300));
        return { sent: false, status: response.status };
      }
      return { sent: true };
    } catch (error) {
      console.error("Email send failed:", error.message);
      return { sent: false, error: error.message };
    }
  }

  console.log(`[email:dev] to=${to} subject=${subject}`);
  return { sent: false, mode: "console" };
}

async function sendAdminNewOrder(order) {
  const html = shell(
    "New order received",
    `<p style="font-size:14px;line-height:1.7;color:#6f6272;margin:0 0 12px">A new order is waiting in the admin dashboard.</p>
     <p style="font-size:14px;line-height:1.7;color:#1c1720;margin:0 0 6px"><strong>Order:</strong> ${escapeHtml(order.reference)}<br>
     <strong>Payment:</strong> ${escapeHtml(order.payment_status)} via ${escapeHtml(order.payment_provider)}<br>
     <strong>Customer:</strong> ${escapeHtml(order.customer_name)} · ${escapeHtml(order.customer_phone)}${order.customer_email ? ` · ${escapeHtml(order.customer_email)}` : ""}<br>
     <strong>Deliver to:</strong> ${escapeHtml(order.address)}, ${escapeHtml(order.city)}, ${escapeHtml(order.state)} — ${escapeHtml(order.pincode)}</p>
     ${order.notes ? `<p style="font-size:13px;line-height:1.6;color:#6f6272;margin:10px 0"><strong>Notes:</strong> ${escapeHtml(order.notes)}</p>` : ""}
     ${orderSummaryHtml(order)}
     <p style="font-size:13px;line-height:1.6;color:#6f6272;margin:16px 0 0">Open the admin dashboard to confirm, pack or ship this order.</p>`
  );
  const text = `New order ${order.reference}\nCustomer: ${order.customer_name} · ${order.customer_phone}\nTotal: ${formatINR(order.total)}\nPayment: ${order.payment_status}`;
  return sendEmail({ to: ORDER_NOTIFICATION_EMAIL, subject: `New order ${order.reference} — ${formatINR(order.total)}`, html, text });
}

async function sendCustomerPaymentConfirmed(order) {
  if (!order.customer_email) return { skipped: true, reason: "No customer email" };
  const html = shell(
    "Payment received. Your order is confirmed.",
    `<p style="font-size:14px;line-height:1.7;color:#6f6272;margin:0 0 12px">Thank you, ${escapeHtml(order.customer_name)}. We have received your payment for order <strong>${escapeHtml(order.reference)}</strong>.</p>
     <p style="font-size:14px;line-height:1.7;color:#6f6272;margin:0 0 12px">We will pack your bottles with care and send you a tracking link when they leave Sirsi. Keep an eye on your fridge — these are living drinks and need to stay cold.</p>
     ${orderSummaryHtml(order)}
     <p style="font-size:13px;line-height:1.7;color:#6f6272;margin:14px 0 0"><strong>Delivering to:</strong><br>${escapeHtml(order.address)}<br>${escapeHtml(order.city)}, ${escapeHtml(order.state)} — ${escapeHtml(order.pincode)}</p>
     <p style="font-size:13px;line-height:1.7;color:#6f6272;margin:14px 0 0">With love from Sirsi,<br>Ranjita Hegde<br>Founder &amp; CEO, Passion &amp; Culture</p>`
  );
  const text = `Payment received for ${order.reference}. Total ${formatINR(order.total)}. Thank you!`;
  return sendEmail({ to: order.customer_email, subject: `Payment received — order ${order.reference}`, html, text });
}

async function sendCustomerStatusUpdate(order) {
  if (!order.customer_email) return { skipped: true, reason: "No customer email" };
  if (!["shipped", "delivered"].includes(order.status)) return { skipped: true, reason: "No email for this status" };
  const title = order.status === "shipped" ? "Your kombucha is on its way." : "Your order has arrived.";
  const tracking = order.tracking_url
    ? `<p style="font-size:14px;line-height:1.7;color:#6f6272;margin:0 0 12px"><strong>Tracking:</strong> <a href="${escapeHtml(order.tracking_url)}" style="color:#7a234b">${escapeHtml(order.tracking_url)}</a></p>`
    : "";
  const html = shell(
    title,
    `<p style="font-size:14px;line-height:1.7;color:#6f6272;margin:0 0 12px">Hi ${escapeHtml(order.customer_name)}, your order <strong>${escapeHtml(order.reference)}</strong> is ${order.status === "shipped" ? "on its way" : "delivered"}.</p>
     ${tracking}
     <p style="font-size:14px;line-height:1.7;color:#6f6272;margin:0 0 12px">Please refrigerate the bottles as soon as they arrive and serve chilled. Once opened, finish within two days.</p>
     ${orderSummaryHtml(order)}
     <p style="font-size:13px;line-height:1.7;color:#6f6272;margin:14px 0 0">With love from Sirsi,<br>Ranjita Hegde<br>Founder &amp; CEO, Passion &amp; Culture</p>`
  );
  const text = `Order ${order.reference} is ${order.status}.${order.tracking_url ? ` Tracking: ${order.tracking_url}` : ""}`;
  return sendEmail({ to: order.customer_email, subject: `Order ${order.reference} — ${order.status}`, html, text });
}

module.exports = {
  sendEmail,
  sendAdminNewOrder,
  sendCustomerPaymentConfirmed,
  sendCustomerStatusUpdate,
  escapeHtml,
  formatINR,
  ADMIN_URL
};
