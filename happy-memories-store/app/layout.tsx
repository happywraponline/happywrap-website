import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
 title: "Happy Memories | Personalised Photo Magnets & Gifts",
 description: "Turn your favourite moments into personalised photo fridge magnets, gifts and keepsakes. Explore bulk orders, event magnets and magnet-making supplies.",
};
export default function RootLayout({children}:{children:React.ReactNode}) {
 return <html lang="en"><body>{children}</body></html>;
}
