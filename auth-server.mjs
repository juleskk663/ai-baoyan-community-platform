import http from 'node:http';import {randomBytes,randomUUID,scrypt as scryptCallback,timingSafeEqual,createHash} from 'node:crypto';import {promisify} from 'node:util';
import worker from './dist/server/index.js';
const scrypt=promisify(scryptCallback),hash=s=>createHash('sha256').update(s).digest('hex');
export function createCampusServer(db,settings={}){
 const sql=db.sqlite;sql.exec("CREATE TABLE IF NOT EXISTS accounts(user_id TEXT PRIMARY KEY REFERENCES users(id),email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,salt TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'user'); CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires_at INTEGER NOT NULL)");
 const failures=new Map();const cookie=(value,age)=>`campus_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${settings.secure?'; Secure':''}`;
 return http.createServer(async(req,res)=>{const reply=(data,status=200,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data))};try{
 const origin=settings.origin||'http://127.0.0.1:4317';const path=new URL(req.url,origin).pathname;
 if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin)return reply({error:'请求来源无效'},403);
 const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('campus_session='))?.slice(15)||'';
 const session=token?sql.prepare('SELECT a.user_id,a.role FROM sessions s JOIN accounts a ON a.user_id=s.user_id WHERE token_hash=? AND expires_at>?').get(hash(token),Date.now()):null;
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>2200000)return reply({error:'请求内容过大'},413);chunks.push(chunk)}const raw=Buffer.concat(chunks);
 if(path==='/api/auth/logout'&&req.method==='POST'||path==='/signout-with-chatgpt'&&req.method==='GET'){
  if(token)sql.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(token));
  if(req.method==='GET'){res.writeHead(303,{'Location':'/','Set-Cookie':cookie('',0),'Cache-Control':'no-store'});return res.end()}
  return reply({ok:true},200,{'Set-Cookie':cookie('',0)});
 }
 if(path==='/api/auth/change-password'){
  if(req.method!=='POST')return reply({error:'请求方法无效'},405);
  if(!session)return reply({error:'请先登录'},401);
  let b;try{b=JSON.parse(raw)}catch{return reply({error:'请求格式无效'},400)}
  if(typeof b.currentPassword!=='string'||!b.currentPassword||b.currentPassword.length>128||typeof b.newPassword!=='string'||b.newPassword.length<8||b.newPassword.length>128)return reply({error:'请填写当前密码，新密码长度为8–128位'},400);
  if(b.newPassword!==b.confirmPassword)return reply({error:'两次输入的新密码不一致'},400);
  if(b.newPassword===b.currentPassword)return reply({error:'新密码不能与当前密码相同'},400);
  const key='password:'+session.user_id;let rate=failures.get(key);if(!rate||rate.until<Date.now()){rate={n:0,until:Date.now()+900000};failures.set(key,rate)}if(rate.n>=10)return reply({error:'尝试过于频繁，请15分钟后重试'},429);rate.n++;
  const account=sql.prepare('SELECT * FROM accounts WHERE user_id=?').get(session.user_id);
  const digest=await scrypt(b.currentPassword,account.salt,64);if(!timingSafeEqual(digest,Buffer.from(account.password_hash,'hex')))return reply({error:'当前密码不正确'},400);
  const salt=randomBytes(16).toString('hex'),passwordHash=(await scrypt(b.newPassword,salt,64)).toString('hex');
  sql.exec('BEGIN');try{const result=sql.prepare('UPDATE accounts SET password_hash=?,salt=? WHERE user_id=? AND password_hash=?').run(passwordHash,salt,session.user_id,account.password_hash);if(!result.changes){sql.exec('ROLLBACK');return reply({error:'密码已被更新，请重新登录'},409)}sql.prepare('DELETE FROM sessions WHERE user_id=?').run(session.user_id);sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}
  failures.delete(key);return reply({ok:true},200,{'Set-Cookie':cookie('',0)});
 }
 if(path==='/signin-with-chatgpt'){res.writeHead(303,{Location:'/?auth=login'});return res.end()}
 if(path==='/api/auth/login'||path==='/api/auth/register'){
  if(req.method!=='POST')return reply({error:'请求方法无效'},405);let b;try{b=JSON.parse(raw)}catch{return reply({error:'请求格式无效'},400)}
  const email=typeof b.email==='string'?b.email.trim().toLowerCase():'';const password=b.password;
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof password!=='string'||password.length<8||password.length>128)return reply({error:'请输入有效邮箱，密码长度为8–128位'},400);
  const ip=req.socket.remoteAddress;let rate=failures.get(ip);if(!rate||rate.until<Date.now()){rate={n:0,until:Date.now()+900000};failures.set(ip,rate)}if(rate.n>=15)return reply({error:'尝试过于频繁，请15分钟后重试'},429);rate.n++;
  let account=sql.prepare('SELECT * FROM accounts WHERE email=?').get(email);
  if(path.endsWith('register')){
   if(typeof b.name!=='string'||!b.name.trim()||b.name.trim().length>24)return reply({error:'请输入1–24字昵称'},400);
   const salt=randomBytes(16).toString('hex'),passwordHash=(await scrypt(password,salt,64)).toString('hex'),id=randomUUID();
   if(account)return reply({error:'无法创建账号，该邮箱可能已注册'},409);
   sql.exec('BEGIN');try{sql.prepare('INSERT INTO users(id,name,created_at) VALUES(?,?,?)').run(id,b.name.trim(),Date.now());sql.prepare('INSERT INTO accounts(user_id,email,password_hash,salt) VALUES(?,?,?,?)').run(id,email,passwordHash,salt);sql.exec('COMMIT')}catch{sql.exec('ROLLBACK');return reply({error:'无法创建账号，请重试或登录'},409)}account={user_id:id};
  }else{
   const digest=await scrypt(password,account?.salt||'invalid-account-salt',64);if(!account||!timingSafeEqual(digest,Buffer.from(account.password_hash,'hex')))return reply({error:'邮箱或密码错误'},401);
  }
  rate.n=0;if(token)sql.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(token));sql.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now());const sessionToken=randomBytes(32).toString('hex');sql.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(sessionToken),account.user_id,Date.now()+604800000);return reply({ok:true},200,{'Set-Cookie':cookie(sessionToken,604800)});
 }
 const headers=new Headers(req.headers);headers.delete('oai-authenticated-user-id');headers.delete('oai-authenticated-user-email');if(session)headers.set('oai-authenticated-user-id',session.user_id);
 const env={...settings.env,DB:db,ADMIN_USER_IDS:session?.role==='admin'?session.user_id:''};const r=await worker.fetch(new Request(origin+req.url,{method:req.method,headers,...(['GET','HEAD'].includes(req.method)?{}:{body:raw})}),env);const responseHeaders=Object.fromEntries(r.headers);if(!path.startsWith('/api/'))responseHeaders['Cache-Control']='no-store';res.writeHead(r.status,responseHeaders);res.end(Buffer.from(await r.arrayBuffer()));
 }catch{reply({error:'请求暂未完成，请稍后重试'},500)}});
}
