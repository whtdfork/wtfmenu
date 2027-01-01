// Set the restaurant UPI address and/or a local merchant QR image path to enable manual payment.
export const settings = {
  upi: "",
  qr: "order/phonepe.png",
  delivery: false,
  deliveryFee: 0,
  // Optional same-origin /orders proxy with Firebase App Check. Empty uses WhatsApp.
  endpoint: "",
  staffEndpoint: "https://asia-south1-whtdfork-df24a.cloudfunctions.net/wdf-staff/staff",
  vapidKey: "BKNCzla0JfF7kaUpDXxNFcy5QzcKjVFGjGfniDZCdam6V9kmcnzpMU7WO_akfkvQFLG0SGdnSs3Tac-Y-ptv7_E", // Optional public Firebase Web Push certificate key
  appCheckKey: "6LfoClAuAAAAADrZ--u7FUOKYxumOIMQHI7KewbT",
};
