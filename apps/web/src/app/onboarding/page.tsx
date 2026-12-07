"use client";
import { useEffect,useMemo,useState } from "react";
import { useRouter } from "next/navigation";
import { createWebBrowserClient } from "@truestay/data-access";
type Role="tenant"|"agent"|"landlord"|"artisan";
const roles:{value:Role;title:string;description:string}[]=[
 {value:"tenant",title:"Find a home",description:"Search properties, book inspections and manage your rental journey."},
 {value:"agent",title:"I’m an agent",description:"Represent properties, manage inspections and connect with tenants."},
 {value:"landlord",title:"I’m a landlord",description:"Manage your properties, tenants and rental activity."},
 {value:"artisan",title:"I’m an artisan",description:"Offer trusted property-related services to customers."},
];
export default function OnboardingPage(){
 const router=useRouter();const client=useMemo(()=>{const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;return url&&key?createWebBrowserClient({url,publishableKey:key}):null;},[]);
 const [role,setRole]=useState<Role>("tenant");const [busy,setBusy]=useState(false);const [checking,setChecking]=useState(true);const [error,setError]=useState("");
 useEffect(()=>{let active=true;async function check(){if(!client){setError("Supabase is not configured.");setChecking(false);return;}const {data:userData}=await client.auth.getUser();if(!userData.user){router.replace("/login");return;}const {data,error}=await client.from("profiles").select("primary_role").eq("id",userData.user.id).maybeSingle();if(!active)return;if(error)setError(error.message);else if(data?.primary_role)router.replace("/");setChecking(false);}void check();return()=>{active=false;};},[client,router]);
 async function complete(){if(!client)return;setBusy(true);setError("");try{const {error}=await client.rpc("complete_role_onboarding",{_role:role});if(error)throw error;router.replace("/");router.refresh();}catch(e){setError(e instanceof Error?e.message:"Could not save your role.");}finally{setBusy(false);}}
 async function logout(){if(client)await client.auth.signOut();router.replace("/login");}
 if(checking)return <main className="auth-page"><section className="auth-panel">Checking your account…</section></main>;
 return <main className="auth-page"><section className="auth-panel auth-panel-wide"><a className="auth-brand" href="/">TrueStay</a><p className="auth-eyebrow">ONE ACCOUNT, YOUR WAY</p><h1>How will you use TrueStay?</h1><p className="auth-description">Choose your primary role. You can request additional roles later.</p><div className="role-grid">{roles.map(r=><button type="button" key={r.value} className={`role-option ${role===r.value?"selected":""}`} onClick={()=>setRole(r.value)} aria-pressed={role===r.value}><span className="role-radio">{role===r.value?"✓":""}</span><strong>{r.title}</strong><span>{r.description}</span></button>)}</div>{error&&<p className="auth-alert auth-error">{error}</p>}<button className="auth-submit" onClick={complete} disabled={busy}>{busy?"Saving…":"Continue"}</button><button className="auth-text-button" onClick={logout}>Sign out</button></section></main>;
}
