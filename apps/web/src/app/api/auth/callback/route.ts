import { redirect } from "next/navigation";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");

  if (!code || !state) {
    return redirect("/login?error=invalid_oauth");
  }

  // Exchange code for token via API (BFF)
  const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/callback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, state }),
    credentials: "include",
  });

  if (!response.ok) {
    return redirect("/login?error=auth_failed");
  }

  // Set session cookie (via API response headers)
  return redirect("/needs");
}
