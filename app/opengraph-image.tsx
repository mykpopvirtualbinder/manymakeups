import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt =
  "Many Makeups by Ana Zarza. Maquillaje y peinado para novias y eventos en Nules, Castellón.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const logoData = await readFile(join(process.cwd(), "public/brand/logo-beige.png"));
const logoSrc = `data:image/png;base64,${logoData.toString("base64")}`;

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f4f1ea",
        }}
      >
        <img src={logoSrc} alt="" width={520} height={520} />
      </div>
    ),
    { ...size },
  );
}
