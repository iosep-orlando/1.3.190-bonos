import { publicUrl } from "../api";
import type { BondDoc } from "../db";
import { formatDate } from "../format";
import { escapeHtml } from "../html";
import { sendMail } from "../mail";
import { formatRate, formatUSD } from "../money";

// ---------------------------------------------------------------------------
// Los mails a inversores. Un mail que falla no deshace la operación: se
// registra en el log y la operación queda hecha (lo importante está en la
// base y se ve en la app).
// ---------------------------------------------------------------------------

function layout(title: string, paragraphs: string[], cta?: { href: string; label: string }): { html: string; text: string } {
  const html = `<div style="font-family:Georgia,serif;color:#1d2a24;max-width:520px">
<p style="font-size:13px;letter-spacing:.04em;color:#8a7346">LENGA · RENTA FIJA</p>
<h1 style="font-size:20px;font-weight:normal">${escapeHtml(title)}</h1>
${paragraphs.map((p) => `<p style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${escapeHtml(p)}</p>`).join("\n")}
${cta ? `<p><a href="${escapeHtml(cta.href)}" style="font-family:Arial,sans-serif;color:#123c2f">${escapeHtml(cta.label)}</a></p>` : ""}
<p style="font-family:Arial,sans-serif;font-size:12px;color:#6b6f66">Sitio de práctica: emisores inventados y dinero simulado.</p></div>`;
  const text = [title, "", ...paragraphs, ...(cta ? ["", `${cta.label}: ${cta.href}`] : [])].join("\n");
  return { html, text };
}

async function safeSend(to: string, subject: string, body: { html: string; text: string }): Promise<void> {
  try {
    await sendMail({ to, subject, ...body, fromName: "Lenga Renta Fija" });
  } catch (error) {
    console.error("No se pudo mandar el mail", subject, error);
  }
}

export async function notifyAllocation(to: string, bond: BondDoc, requestedCents: number, allocatedCents: number, cutoffBp: number): Promise<void> {
  const rate = bond.couponType === "fixed" ? `tasa ${formatRate(cutoffBp)}` : `margen ${formatRate(cutoffBp)} sobre la referencia`;
  const title = allocatedCents > 0 ? `${bond.ticker}: te adjudicaron ${formatUSD(allocatedCents)}` : `${bond.ticker}: tu orden quedó afuera`;
  const paragraphs =
    allocatedCents > 0
      ? [
          `La licitación de ${bond.name} de ${bond.issuerName} cerró con ${rate}.`,
          `Pediste ${formatUSD(requestedCents)} de nominal y te adjudicaron ${formatUSD(allocatedCents)} a la par. Ya se debitó de tu cuenta y el calendario de cobros está en tu cartera.`,
        ]
      : [`La licitación de ${bond.name} cerró con ${rate}, por debajo de la tasa que pediste. Los ${formatUSD(requestedCents)} comprometidos vuelven a estar disponibles.`];
  await safeSend(to, title, layout(title, paragraphs, { href: `${publicUrl()}/cartera`, label: "Ver mi cartera" }));
}

export async function notifyPayment(to: string, bond: BondDoc, date: Date, couponCents: number, principalCents: number): Promise<void> {
  const title = principalCents > 0 ? `${bond.ticker}: cobraste el último cupón y el capital` : `${bond.ticker}: cobraste el cupón`;
  const parts = [`Cupón del ${formatDate(date.toISOString())}: ${formatUSD(couponCents)}.`];
  if (principalCents > 0) parts.push(`Devolución del capital al vencimiento: ${formatUSD(principalCents)}.`);
  parts.push("El importe ya está en tu cuenta de efectivo.");
  await safeSend(to, title, layout(title, parts, { href: `${publicUrl()}/cartera`, label: "Ver mi cartera" }));
}

export async function notifyAlert(to: string, title: string, body: string): Promise<void> {
  await safeSend(to, `Alerta: ${title}`, layout(title, [body], { href: `${publicUrl()}/alertas`, label: "Ver mis alertas" }));
}
