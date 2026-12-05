## 2. Network and link layer
- Laptop and phones join the same Wi-Fi hotspot; each gets a private IPv4 address from the hotspot's DHCP.
- The server listens on `0.0.0.0:3000` (all interfaces) and prints its one LAN address (virtual adapters skipped) plus a QR code, so phones join by scanning — no typing or config.
- Hotspots with client isolation are avoided (we tested the exact laptop, phones and hotspot beforehand).
