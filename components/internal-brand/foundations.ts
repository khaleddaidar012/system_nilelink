import { IBM_Plex_Sans_Arabic } from "next/font/google"
import "./foundations.css"
import "./components.css"
import "./shell.css"

export const internalArabicFont = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-nl-plex-arabic",
  display: "swap",
})
