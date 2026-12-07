"use client";
import Link from "next/link";
import { useEffect,useMemo,useState } from "react";
import { useRouter } from "next/navigation";
import { createWebBrowserClient } from "@truestay/data-access";
export default function AuthCallbackPage(){
 const router=useRouter();const [message,setMessage]=useState("Confirming your account…");
 const client=useMemo(()=>{const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;return url&&key?createWebBrowserClient({url,publishableKey:key}):null;},[]);
 useEffect(()=>{let active=true;async function run(){if(!client){setMessage("Supabase is not configured.");return;}const params=new URLSearchParams(window.location.search);const code=params.get("code");const issue=params.get("error_description");if(issue){setMessage(issue);return;}if(!code){setMessage("This confirmation link is invalid or expired. Request a new link.");return;}const {error}=await client.auth.exchangeCodeForSession(code);if(!active)return;if(error){setMessage(error.message);return;}const next=params.get("next");router.replace(next&&next.startsWith("/")&&!next.startsWith("//")?next:"/onboarding");router.refresh();}void run();return()=>{active=false;};},[client,router]);
 return <main className="auth-page"><section className="auth-panel"><Link className="auth-brand" href="/">TrueStay</Link><h1>Finishing sign-in</h1><p className="auth-description">{message}</p><Link href="/login">Return to sign in</Link></section></main>;
}
