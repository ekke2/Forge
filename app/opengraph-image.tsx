import { ImageResponse } from "next/og";

export const alt = "Forge — project management where your code lives";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#F4F1E9",
          padding: 80,
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "linear-gradient(rgba(41,45,41,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(41,45,41,0.06) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 14,
              background: "#B77B55",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg width="48" height="48" viewBox="0 0 32 32" fill="none">
              <path
                d="M9 7.5C9 6.67157 9.67157 6 10.5 6H22.5C23.3284 6 24 6.67157 24 7.5C24 8.32843 23.3284 9 22.5 9H12V14H19.5C20.3284 14 21 14.6716 21 15.5C21 16.3284 20.3284 17 19.5 17H12V25C12 25.8284 11.3284 26.5 10.5 26.5C9.67157 26.5 9 25.8284 9 25V7.5Z"
                fill="#F7F3EA"
              />
              <path d="M23.5 18.5L27 22L23.5 25.5L20 22L23.5 18.5Z" fill="#2B2F2B" />
            </svg>
          </div>
          <div style={{ fontSize: 34, fontWeight: 600, color: "#292D29" }}>
            Forge
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div
            style={{
              fontSize: 68,
              fontWeight: 600,
              color: "#292D29",
              lineHeight: 1.1,
              maxWidth: 900,
              letterSpacing: -1.5,
            }}
          >
            Your project management should live where your code already lives.
          </div>
          <div style={{ fontSize: 30, color: "#66645B" }}>
            GitHub issues, pull requests, tasks and activity — one workspace.
          </div>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {["Issues", "Pull requests", "My Tasks", "Activity"].map((t) => (
            <div
              key={t}
              style={{
                fontSize: 22,
                color: "#3F433F",
                border: "1px solid #DCD6C9",
                background: "#FAF8F3",
                borderRadius: 8,
                padding: "8px 16px",
              }}
            >
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
