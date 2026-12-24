// Set the restaurant UPI address and/or a local merchant QR image path to enable manual payment.
export const settings = {
  upi: "",
  qr: "",
  delivery: false,
  deliveryFee: 0,
  // Optional HTTPS receiver for a future Android order service. Empty uses WhatsApp.
  endpoint: "",
  vapidKey: "", // Optional public Firebase Web Push certificate key
  appCheckKey: "6LfoClAuAAAAADrZ--u7FUOKYxumOIMQHI7KewbT",
};
