import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import QRCode from "qrcode";

export const Route = createFileRoute("/api/public/qr/$bookingId")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const url = new URL(request.url);
        const token = url.searchParams.get("t") || "";
        const bookingId = params.bookingId;

        if (!bookingId || !token) {
          return new Response("Missing parameters", { status: 400 });
        }

        const { data, error } = await supabaseAdmin
          .from("bookings")
          .select("id, confirmation_token")
          .eq("id", bookingId)
          .maybeSingle();

        if (error || !data || data.confirmation_token !== token) {
          return new Response("Not found", { status: 404 });
        }

        const payload = `slottr://check-in/${data.id}/${data.confirmation_token}`;
        const png = await QRCode.toBuffer(payload, {
          width: 512,
          margin: 2,
          color: { dark: "#000000", light: "#ffffff" },
          errorCorrectionLevel: "M",
        });

        return new Response(new Uint8Array(png), {
          status: 200,
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": "public, max-age=86400",
          },
        });
      },
    },
  },
});
