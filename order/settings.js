// Set the restaurant UPI address and/or a local merchant QR image path to enable manual payment.
export const settings = {
  upi: "",
  qr: "",
  delivery: false,
  deliveryFee: 0,
  // Optional HTTPS receiver for a future Android order service. Empty uses WhatsApp.
  endpoint: "",
  vapidKey: "BKNCzla0JfF7kaUpDXxNFcy5QzcKjVFGjGfniDZCdam6V9kmcnzpMU7WO_akfkvQFLG0SGdnSs3Tac-Y-ptv7_E", // Optional public Firebase Web Push certificate key
  appCheckKey: "6LfoClAuAAAAADrZ--u7FUOKYxumOIMQHI7KewbT",
};
