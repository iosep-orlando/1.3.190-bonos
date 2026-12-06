// El envío sin servidor de correo ni base: Nodemailer y la colección
// outbox se sustituyen por espías.
const mockSendMail = jest.fn(async () => ({}));
const mockCreateTransport = jest.fn(() => ({ sendMail: mockSendMail }));
const mockInsertOne = jest.fn(async () => ({}));
jest.mock("nodemailer", () => ({ __esModule: true, default: { createTransport: (...args: unknown[]) => (mockCreateTransport as (...a: unknown[]) => unknown)(...args) } }));
jest.mock("@/lib/db", () => ({ collections: async () => ({ outbox: { insertOne: mockInsertOne } }) }));

import { sendMail } from "@/lib/mail";

const mail = {
  to: "ana@lenga.test",
  subject: "Te adjudicaron",
  html: "<p>Hola</p>",
  text: "Hola",
  fromName: "Lenga Renta Fija",
  attachments: [{ filename: "detalle.pdf", content: Buffer.from("%PDF"), contentType: "application/pdf" }],
};

describe("sendMail", () => {
  afterEach(() => {
    delete process.env.MAIL_TRANSPORT;
    jest.clearAllMocks();
  });

  it("por SMTP (MailHog en local): una sola conexión reutilizada", async () => {
    await sendMail(mail);
    await sendMail(mail);
    expect(mockCreateTransport).toHaveBeenCalledTimes(1);
    expect(mockCreateTransport).toHaveBeenCalledWith(expect.objectContaining({ host: "localhost", port: 1025, pool: true }));
    expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "ana@lenga.test", from: '"Lenga Renta Fija" <no-responder@lenga.local>', attachments: mail.attachments }));
    expect(mockInsertOne).not.toHaveBeenCalled();
  });

  it("en la demo (outbox): se guarda en la bandeja y no sale nada", async () => {
    process.env.MAIL_TRANSPORT = "outbox";
    await sendMail(mail);
    expect(mockSendMail).not.toHaveBeenCalled();
    expect(mockInsertOne).toHaveBeenCalledWith(expect.objectContaining({ to: "ana@lenga.test", attachments: [{ filename: "detalle.pdf", size: 4, contentType: "application/pdf" }] }));
  });
});
