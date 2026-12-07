"use client";
import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createWebBrowserClient } from "@truestay/data-access";
type Mode = "login" | "signup" | "forgot" | "reset";
const labels: Record<Mode, [string,string,string]> = {
 login:["Welcome back","Sign in to continue to your TrueStay account.","Sign in"],
 signup:["Create your account","Join TrueStay to discover homes and manage property activity.","Create account"],
 forgot:["Reset your password","Enter your email and we’ll send you a secure reset link.","Send reset link"],
 reset:["Choose a new password","Use a strong password you have not used elsewhere.","Update password"],
};
export function AuthForm({mode}:{mode:Mode}) {
 const router=useRouter();
 const client=useMemo(()=>{const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;return url&&key?createWebBrowserClient({url,publishableKey:key}):null;},[]);
 const [name,setName]=useState("");const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [confirm,setConfirm]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setError("");setMessage("");if(!client){setError("Supabase is not configured. Add the web URL and publishable key to apps/web/.env.local.");return;}if((mode==="signup"||mode==="reset")&&password.length<8){setError("Use a password with at least 8 characters.");return;}if(mode==="reset"&&password!==confirm){setError("The passwords do not match.");return;}setBusy(true);try{
  if(mode==="login"){const {error}=await client.auth.signInWithPassword({email:email.trim(),password});if(error)throw error;router.replace("/onboarding");router.refresh();}
  else if(mode==="signup"){const {data,error}=await client.auth.signUp({email:email.trim(),password,options:{data:{full_name:name.trim()},emailRedirectTo:`${window.location.origin}/auth/callback`}});if(error)throw error;if(data.session){router.replace("/onboarding");router.refresh();}else setMessage("Account created. Check your email and confirm your address before signing in.");}
  else if(mode==="forgot"){const {error}=await client.auth.resetPasswordForEmail(email.trim(),{redirectTo:`${window.location.origin}/auth/callback?next=/reset-password`});if(error)throw error;setMessage("If an account exists for that email, a password reset link has been sent.");}
  else {const {error}=await client.auth.updateUser({password});if(error)throw error;setMessage("Password updated. You can now sign in.");window.setTimeout(()=>router.replace("/login"),800);}
 }catch(err){setError(err instanceof Error?err.message:"Something went wrong. Please try again.");}finally{setBusy(false);}}
 const [title,description,button]=labels[mode];
 return <main className="auth-page"><section className="auth-panel"><Link className="auth-brand" href="/">TrueStay</Link><p className="auth-eyebrow">YOUR PROPERTY JOURNEY STARTS HERE</p><h1>{title}</h1><p className="auth-description">{description}</p><form className="auth-form" onSubmit={submit}>
 {mode==="signup"&&<label>Full name<input autoComplete="name" value={name} onChange={e=>setName(e.target.value)} required /></label>}
 {mode!=="reset"&&<label>Email address<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label>}
 {(mode==="login"||mode==="signup"||mode==="reset")&&<label>{mode==="reset"?"New password":"Password"}<input type="password" autoComplete={mode==="login"?"current-password":"new-password"} minLength={8} value={password} onChange={e=>setPassword(e.target.value)} required /></label>}
 {mode==="reset"&&<label>Confirm new password<input type="password" minLength={8} value={confirm} onChange={e=>setConfirm(e.target.value)} required /></label>}
 {error&&<p className="auth-alert auth-error" role="alert">{error}</p>}{message&&<p className="auth-alert auth-success" role="status">{message}</p>}
 <button className="auth-submit" disabled={busy}>{busy?"Please wait…":button}</button></form>
 {mode==="login"&&<p className="auth-small"><Link href="/forgot-password">Forgot password?</Link></p>}
 <div className="auth-footer">{mode==="login"&&<>New to TrueStay? <Link href="/signup">Create an account</Link></>}{mode==="signup"&&<>Already registered? <Link href="/login">Sign in</Link></>}{(mode==="forgot"||mode==="reset")&&<>Back to <Link href="/login">sign in</Link></>}</div><Link className="auth-back" href="/">← Back to property search</Link></section></main>;
}
