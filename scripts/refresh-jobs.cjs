"use strict";
const fs=require("node:fs"),path=require("node:path");
const OUT=path.join(__dirname,"..","jobs-feed.json"),now=Date.now();
const TARGETS={
 Yemen:{code:"YE",aliases:["yemen","اليمن","sanaa","sana","aden","taiz","ibb","hadramawt","hodeidah","mukalla","marib","الحديدة","صنعاء","عدن","تعز","إب"]},
 "Saudi Arabia":{code:"SA",aliases:["saudi arabia","kingdom of saudi","ksa","السعودية","الرياض","جدة","الدمام","مكة","المدينة","riyadh","jeddah","dammam"]},
 "United Arab Emirates":{code:"AE",aliases:["united arab emirates","uae","الإمارات","الامارات","dubai","abu dhabi","sharjah","دبي","أبوظبي","ابوظبي"]},
 Oman:{code:"OM",aliases:["oman","عمان","مسقط","muscat","salalah","صلالة"]},
 Qatar:{code:"QA",aliases:["qatar","قطر","doha","الدوحة"]},
 Bahrain:{code:"BH",aliases:["bahrain","البحرين","manama","المنامة"]},
 Iraq:{code:"IQ",aliases:["iraq","العراق","baghdad","بغداد","erbil","اربيل","basra","البصرة"]},
 Jordan:{code:"JO",aliases:["jordan","الأردن","الاردن","amman","العقبة","aqaba"]}
};
function decode(s){return String(s||"").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();}
function tag(block,name){const m=block.match(new RegExp("<"+name+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+name+">","i"));return m?decode(m[1]):"";}
function linkFrom(block){const m=block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);return m?m[1]:(tag(block,"link")||tag(block,"guid"));}
function inferCountry(text){const s=String(text||"").toLowerCase();for(const [country,data] of Object.entries(TARGETS))if(data.aliases.some(a=>s.includes(a.toLowerCase())))return {country,countryCode:data.code};return null;}
function isoDate(value){const d=Date.parse(value||"");return Number.isFinite(d)?new Date(d).toISOString():new Date(now).toISOString();}

const ARABIC_MONTHS={"يناير":1,"فبراير":2,"مارس":3,"أبريل":4,"ابريل":4,"مايو":5,"يونيو":6,"يوليو":7,"أغسطس":8,"اغسطس":8,"سبتمبر":9,"أكتوبر":10,"اكتوبر":10,"نوفمبر":11,"ديسمبر":12};
function parseDateLabel(value){
 const s=String(value||"").trim();
 let m=s.match(/(\d{1,2})\s+([^\s]+)\s+(\d{4})/);
 if(m&&ARABIC_MONTHS[m[2]])return new Date(Date.UTC(Number(m[3]),ARABIC_MONTHS[m[2]]-1,Number(m[1]),23,59,59)).toISOString();
 const d=Date.parse(s);return Number.isFinite(d)?new Date(d).toISOString():null;
}
function parseDateOnlyUtc(value){
 const s=String(value||"").trim();
 const timestamp=Date.parse(s+" 00:00:00 UTC");
 return Number.isFinite(timestamp)?new Date(timestamp).toISOString():parseDateLabel(s);
}
function decodePreserving(value){
 return String(value||"").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n)));
}
function stripHtml(html){
 return decodePreserving(String(html||"").replace(/<br\s*\/?>/gi,"\n").replace(/<\/(?:p|div|li|h\d)>/gi,"\n").replace(/<[^>]+>/g," "))
  .replace(/[ \t]+\n/g,"\n").replace(/\n[ \t]+/g,"\n").replace(/\n{2,}/g,"\n").trim();
}
function fieldValue(text,label){
 const lines=String(text||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 for(let i=0;i<lines.length;i++){
  const at=lines[i].search(label);
  if(at>=0){const value=lines[i].slice(at).replace(label,"").trim();return value||lines[i+1]||"";}
 }
 return "";
}
function isOfficialApplicationUrl(value){
 try{
  const url=new URL(String(value||""));
  if(url.protocol!=="https:"||url.username||url.password||url.pathname==="/")return false;
  const host=url.hostname.toLowerCase().replace(/^www\./,"");
  if(!host.includes(".")||/\.(?:invalid|example|test|localhost)$/.test(host))return false;
  const blocked=["t.me","telegram.me","telegra.ph","reliefweb.int","linkedin.com","facebook.com","instagram.com","x.com","twitter.com","t.co","bit.ly","tinyurl.com","linktr.ee","wa.me","whatsapp.com","forms.gle"];
  return !blocked.some(root=>host===root||host.endsWith("."+root));
 }catch(_){return false;}
}
function firstDirectApplicationLink(markup){
 const re=/<a\b[^>]*href=["'](https:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
 for(const match of String(markup||"").matchAll(re)){
  const label=stripHtml(match[2]);
  if(/(?:apply|application|submit|apply now|التقديم|تقديم|قدّم|قدم|استمارة)/i.test(label)&&isOfficialApplicationUrl(match[1]))return match[1];
 }
 return "";
}
function parseYemenHrJobs(html){
 const source=String(html||""),marks=[...source.matchAll(/data-post="hr_yemen\/(\d+)"/g)],out=[];
 for(let i=0;i<marks.length;i++){
  const at=marks[i].index,from=Math.max(0,source.lastIndexOf('class="tgme_widget_message_wrap',at));
  const next=i+1<marks.length?source.lastIndexOf('class="tgme_widget_message_wrap',marks[i+1].index):source.length;
  const block=source.slice(from,next>from?next:source.length),textMatch=block.match(/class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const plain=stripHtml(textMatch?textMatch[1]:block);
  const title=fieldValue(plain,/المسمى الوظيفي\s*[:：]?/i);
  const organization=fieldValue(plain,/الجهة\s*[:：]?/i);
  const location=fieldValue(plain,/الموقع\s*[:：]?/i);
  const published=fieldValue(plain,/تاريخ النشر\s*[:：]?/i);
  const deadline=fieldValue(plain,/آخر موعد للتقديم\s*[:：]?/i);
  if(!title||!location||!published)continue;
  const publishedAt=parseDateLabel(published);
  if(!publishedAt)continue;
  const deadlineAt=parseDateLabel(deadline);
  if(deadlineAt&&Date.parse(deadlineAt)<now)continue;
  const links=[...block.matchAll(/href=["'](https:\/\/[^"']+)["']/gi)].map(match=>match[1]).filter(link=>!/^https:\/\/(?:www\.)?telegra\.ph\//i.test(link));
  const applicationUrl=links.find(isOfficialApplicationUrl)||"";
  if(!applicationUrl)continue;
  const postId=marks[i][1];
  const summaryMatch=plain.match(/(?:المؤهلات المطلوبة|المؤهلات|المتطلبات|الشروط|المهام والمسؤوليات|وصف الوظيفة)\s*[:：]\s*([\s\S]{1,800}?)(?=\n(?:آخر موعد للتقديم|طريقة التقديم|رابط التقديم|الموقع|تاريخ النشر|المسمى الوظيفي)\s*[:：]|$)/i);
  const summaryAr=String(summaryMatch?.[1]||"").replace(/\s+/g," ").trim().slice(0,700);
  out.push({
   id:"yemenhr:"+postId,title:decode(title).slice(0,180),
   organization:decode(organization||"إعلان عبر YemenHR"),
   location:decode(location)+", Yemen",city:decode(location),
   country:"Yemen",countryCode:"YE",publishedAt,
   deadline:deadline?decode(deadline):"",source:"YemenHR public jobs channel",
   url:applicationUrl,
   applicationUrl,sourceUrl:"https://t.me/hr_yemen/"+postId,summaryAr,
   expiresAt:deadlineAt||new Date(now+30*86400000).toISOString()
  });
 }
 return out;
}
function parseCareersSaIndex(html){
 const out=[],seen=new Set();
 const re=/<a\b[^>]*href=["']([^"']*\/en\/jobs\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
 for(const m of String(html||"").matchAll(re)){
  const url=new URL(m[1],"https://www.careers.sa");
  if(/\/en\/jobs\/company(?:\/|$)/i.test(url.pathname))continue;
  const title=stripHtml(m[2]).replace(/\s+/g," ").trim();
  if(!seen.has(url.href)&&title){seen.add(url.href);out.push({url:url.href,title});}
 }
 return out.slice(0,20);
}
function parseCareersSaJob(html,url,fallbackTitle){
 const lines=stripHtml(html).split("\n").map(x=>x.trim()).filter(Boolean);
 const h1=(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)||[])[1];
 const title=stripHtml(h1||fallbackTitle).replace(/\s+/g," ").trim();
 const orgLine=lines.find(line=>/^Jobs\s*[\/›]\s*/i.test(line))||"";
 const organization=orgLine.replace(/^Jobs\s*(?:\/|›)\s*/i,"").trim()||"Employer listing via Careers.sa";
 const locationLine=lines.find(line=>/,\s*Saudi Arabia/i.test(line))||"Saudi Arabia";
 const locationMatch=locationLine.match(/([A-Za-z][A-Za-z .'-]{1,45},\s*Saudi Arabia)/i);
 const location=locationMatch?locationMatch[1]:"Saudi Arabia";
 const dateLine=lines.find(line=>/First found/i.test(line))||"";
 const firstFound=(dateLine.match(/First found\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i)||[])[1];
 const publishedAt=firstFound?parseDateOnlyUtc(firstFound):new Date(now).toISOString();
 const eligibility=/Targeting Saudi nationals/i.test(lines.join(" "))?"Saudi nationals":"";
 const applicationUrl=firstDirectApplicationLink(html)||(isOfficialApplicationUrl(url)?url:"");
 if(!applicationUrl)return null;
 return {
  id:"careers-sa:"+url.split("/").pop(),title:title.slice(0,180),organization,
  location,city:location.split(",")[0],country:"Saudi Arabia",countryCode:"SA",
  publishedAt,source:"Careers.sa employer listing",url:applicationUrl,applicationUrl,sourceUrl:url,eligibility,summary:lines.slice(1,7).join(" · ").slice(0,700),
  expiresAt:new Date(now+14*86400000).toISOString()
 };
}
async function fetchYemenHrJobs(){
 const url="https://t.me/s/hr_yemen";
 const html=await getText(url);
 return parseYemenHrJobs(html);
}
async function fetchCareersSaJobs(){
 const indexUrl="https://www.careers.sa/en/jobs";
 const html=await getText(indexUrl),links=parseCareersSaIndex(html),items=[];
 for(const link of links){
  try{const detail=await getText(link.url);const item=parseCareersSaJob(detail,link.url,link.title);if(item.title)items.push(item);}
  catch(error){console.warn("careers.sa detail unavailable: "+link.url+" "+String(error.message||error).slice(0,120));}
 }
 return items;
}

function parseRss(xml,source){
 const blocks=[...String(xml||"").matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map(match=>match[0]),out=[];
 for(const block of blocks){
  const title=tag(block,"title"),sourceUrl=linkFrom(block),url=isOfficialApplicationUrl(sourceUrl)?sourceUrl:"";
  const description=tag(block,"description")||tag(block,"summary")||tag(block,"content");
  const locationMatch=(description+" "+block).match(/(?:Duty Station|Location|Duty station|الموقع)\s*[:：]\s*([^<\n\r;|]{2,100})/i);
  const location=locationMatch?decode(locationMatch[1]):"",place=inferCountry(location+" "+description.slice(0,1200));
  if(!title||!url||!place)continue;
  const published=tag(block,"pubDate")||tag(block,"published")||tag(block,"updated")||tag(block,"dc:date");
  const deadline=(description+" "+block).match(/(?:Deadline|Closing Date|Application deadline|آخر موعد)\s*[:：]\s*([^<\n\r;|]{4,50})/i);
  out.push({id:tag(block,"guid")||url,title:title.slice(0,180),organization:source,location:location||place.country,city:location||"",country:place.country,countryCode:place.countryCode,publishedAt:isoDate(published),deadline:deadline?decode(deadline[1]):"",source,url,applicationUrl:url,summary:stripHtml(description).slice(0,700),sourceUrl,expiresAt:new Date(now+30*86400000).toISOString()});
 }
 return out;
}
async function getText(url){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);try{const r=await fetch(url,{signal:controller.signal,headers:{Accept:"application/rss+xml, application/atom+xml, application/xml, text/xml, application/json;q=0.9, */*;q=0.8","User-Agent":"DalilnaJobFeed/2.1 (+https://github.com/baraagpt6-droid/dalilna)"}});if(!r.ok)throw new Error("HTTP "+r.status);return await r.text();}finally{clearTimeout(timer);}}
async function reliefWeb(app){
 const url="https://api.reliefweb.int/v2/jobs?appname="+encodeURIComponent(app)+"&preset=latest&profile=list&limit=100&fields[include]=date.created,country.name,city,source.name,date.closing,body";
 const data=JSON.parse(await getText(url)),items=[];
 for(const row of data.data||[]){
  const fields=row.fields||{},country=Array.isArray(fields.country)?fields.country[0]?.name:fields.country?.name;
  const place=inferCountry(country+" "+(fields.city||"")),body=String(fields["body-html"]||fields.body||fields.description||"");
  const applicationUrl=firstDirectApplicationLink(body);
  if(!place||!fields.url||!fields.title||!applicationUrl)continue;
  items.push({id:"reliefweb:"+row.id,title:fields.title,organization:fields.source?.name||"ReliefWeb",location:[fields.city,country].filter(Boolean).join(", "),city:fields.city||"",country:place.country,countryCode:place.countryCode,publishedAt:isoDate(fields.date?.created),deadline:fields.date?.closing||"",source:"ReliefWeb direct employer application",url:applicationUrl,applicationUrl,sourceUrl:fields.url,summary:stripHtml(body).slice(0,700),expiresAt:new Date(now+30*86400000).toISOString()});
 }
 return items;
}

function jobQuality(item){
 return (item.title?3:0)+(item.organization?2:0)+(item.location?2:0)
  +(item.summary||item.summaryAr?2:0)+(item.deadline?1:0)+(item.sourceUrl?1:0);
}
function dedupeJobs(records,nowMs=Date.now()){
 const selected=new Map();
 for(const item of Array.isArray(records)?records:[]){
  if(!item||typeof item!=="object")continue;
  const url=String(item.applicationUrl||item.url||"").split("#")[0].trim();
  if(!url||item.url!==url||!isOfficialApplicationUrl(url))continue;
  if(/\/en\/jobs\/company(?:\/|$)/i.test(url))continue;
  const expiry=Date.parse(item.expiresAt||"");
  if(!Number.isFinite(expiry)||expiry<=nowMs)continue;
  const id=String(item.id||"").trim().toLowerCase();
  const key=id?"id:"+id:"url:"+url.toLowerCase();
  const previous=selected.get(key);
  if(!previous||jobQuality(item)>jobQuality(previous)||
    (jobQuality(item)===jobQuality(previous)&&Date.parse(item.publishedAt||0)>Date.parse(previous.publishedAt||0))){
   selected.set(key,{...item,url,applicationUrl:url});
  }
 }
 return [...selected.values()].sort((a,b)=>Date.parse(b.publishedAt||0)-Date.parse(a.publishedAt||0)).slice(0,300);
}
async function main(){
 let prev={items:[]};
 try{prev=JSON.parse(fs.readFileSync(OUT,"utf8"));}catch(_){}
 const fresh=[],sources=[],feeds=[["UN Careers RSS","https://careers.un.org/jobfeed?isPage=true"]];
 String(process.env.DALILNA_JOB_RSS_FEEDS||"").split(/[\r\n,]+/).map(x=>x.trim()).filter(Boolean).forEach((url,i)=>feeds.push(["Configured RSS "+(i+1),url]));
 for(const [name,url] of feeds){
  try{const items=parseRss(await getText(url),name);fresh.push(...items);sources.push({name,url,status:"ok",count:items.length});}
  catch(e){sources.push({name,url,status:"unavailable",message:String(e.message||e).slice(0,160),count:0});}
 }
 for(const [name,loader,url] of [["YemenHR public channel",fetchYemenHrJobs,"https://t.me/s/hr_yemen"],["Careers.sa public listings",fetchCareersSaJobs,"https://www.careers.sa/en"]]){
  try{const items=await loader();fresh.push(...items);sources.push({name,url,status:"ok",count:items.length});}
  catch(e){sources.push({name,url,status:"unavailable",message:String(e.message||e).slice(0,160),count:0});}
 }
 const app=String(process.env.RELIEFWEB_APPNAME||"").trim();
 if(app){
  try{const items=await reliefWeb(app);fresh.push(...items);sources.push({name:"ReliefWeb Jobs API",url:"https://api.reliefweb.int/v2/jobs",status:"ok",count:items.length});}
  catch(e){sources.push({name:"ReliefWeb Jobs API",url:"https://api.reliefweb.int/v2/jobs",status:"unavailable",message:String(e.message||e).slice(0,160),count:0});}
 }else sources.push({name:"ReliefWeb Jobs API",url:"https://api.reliefweb.int/v2/jobs",status:"skipped",message:"RELIEFWEB_APPNAME is not configured.",count:0});
 const old=Array.isArray(prev.items)?prev.items:[];
 const items=dedupeJobs([...old,...fresh],now);
 if(!fresh.length&&!items.length){
  console.log("No live jobs were received; expired and duplicate records remain excluded.");
  console.log(JSON.stringify(sources));
  return;
 }
 if(JSON.stringify(items)===JSON.stringify(old)&&JSON.stringify(sources)===JSON.stringify(prev.sources||[])){
  console.log("No job-feed content or source-status changes; no commit needed.");
  return;
 }
 fs.writeFileSync(OUT,JSON.stringify({schemaVersion:1,fetchedAt:new Date(now).toISOString(),refreshedBy:"GitHub Actions six-hour jobs refresh",sources,items},null,2)+"\n");
 const filtered=Math.max(0,old.length+fresh.length-items.length);
 console.log("Refreshed job index: "+fresh.length+" fresh, "+items.length+" active unique, "+filtered+" expired/duplicate filtered.");
 console.log(JSON.stringify(sources));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={parseRss,parseDateLabel,parseYemenHrJobs,parseCareersSaIndex,parseCareersSaJob,dedupeJobs};
