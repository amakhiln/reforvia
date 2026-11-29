import { NextResponse, type NextRequest } from "next/server";
import { emailLink } from "@/lib/auth";
import { routeClient } from "@/lib/supabase/route";

// The links in supabase/templates. A token hash, unlike a code, also works when the email is opened on another device
// or browser than the one that asked for it.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const link = emailLink(searchParams.get("type"));
  const supabase = token_hash && link ? await routeClient() : null;
  if (token_hash && link && supabase) {
    const { error } = await supabase.auth.verifyOtp({ type: link.type, token_hash });
    if (!error) return NextResponse.redirect(`${origin}${link.ok}`);
  }
  return NextResponse.redirect(`${origin}${link?.failed ?? "/login?error=confirmation"}`);
}
