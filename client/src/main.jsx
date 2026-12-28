import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { CartProvider } from "./CartContext";
import { AccountProvider } from "./AccountContext";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <CartProvider>
        <AccountProvider>
          <App />
        </AccountProvider>
      </CartProvider>
    </BrowserRouter>
  </StrictMode>
);
