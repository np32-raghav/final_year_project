import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeFile, mkdir } from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { isManagementRole } from "@/lib/authz";
import { PAYMENT_SCREENSHOTS_DIR } from "@/lib/payment-screenshots";

// Product images are a management function (ADMIN/MANAGER only). Payment
// screenshots are uploaded by whoever is completing the sale — including a
// CASHIER — as part of the QR payment verification workflow (§13), so that
// folder is allowed for any authenticated staff member.
const CASHIER_ALLOWED_FOLDERS = new Set(["payments"]);

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const folder = (formData.get("folder") as string) || "products";

    const isAllowed = isManagementRole(session.user.role) || CASHIER_ALLOWED_FOLDERS.has(folder);
    if (!isAllowed) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    if (!file) {
      return NextResponse.json(
        { message: "No file provided" },
        { status: 400 }
      );
    }

    // Validate file type
    const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { message: "Invalid file type. Only JPEG, PNG, WebP, and GIF are allowed." },
        { status: 400 }
      );
    }

    // Validate file size (max 5MB)
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      return NextResponse.json(
        { message: "File too large. Maximum size is 5MB." },
        { status: 400 }
      );
    }

    // Create unique filename
    const timestamp = Date.now();
    const randomString = Math.random().toString(36).substring(2, 8);
    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const filename = `${timestamp}-${randomString}.${extension}`;

    // Payment screenshots may contain sensitive payment info, so they're
    // saved outside `public/` — never directly web-accessible, only through
    // the authenticated /api/payments/[id]/screenshot route (see
    // lib/payment-screenshots.ts). Product images (and anything else) stay
    // under `public/uploads/<folder>` as before — those are meant to be
    // publicly viewable without auth (e.g. shown in the POS grid).
    const uploadDir = folder === "payments" ? PAYMENT_SCREENSHOTS_DIR : path.join(process.cwd(), "public", "uploads", folder);
    if (!existsSync(uploadDir)) {
      await mkdir(uploadDir, { recursive: true });
    }

    // Save file
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const filePath = path.join(uploadDir, filename);
    await writeFile(filePath, buffer);

    // For payments this "url" is really just a stored reference (resolved
    // server-side via resolveScreenshotPath, never used as a literal
    // browser-navigable link) — kept in the same `/uploads/<folder>/<file>`
    // shape for backward compatibility with existing screenshotUrl values.
    const publicUrl = `/uploads/${folder}/${filename}`;

    return NextResponse.json({ url: publicUrl }, { status: 201 });
  } catch (error) {
    console.error("Error uploading file:", error);
    return NextResponse.json(
      { message: "Error uploading file" },
      { status: 500 }
    );
  }
}
