async function checkHiAgent(response){if(response.ok)return;let code;try{code=(await response.clone().json()).ResponseMetadata?.Error?.Code}catch{}const e=new Error('HiAgent request failed');e.publicMessage=code==='NotEnabled.Warning'?'智能体的后端 API 服务未开启，请在 HiAgent 开启服务开关并重新发布。':response.status===401?'智能体鉴权失败，请检查 API 密钥及发布渠道。':response.status===404?'智能体接口地址无效，请检查 API 访问地址。':`智能体接口调用失败（HTTP ${response.status}），请稍后重试。`;throw e;}
export async function collectAnswer(response){
 await checkHiAgent(response);
 if(!response.headers.get('content-type')?.includes('text/event-stream'))throw new Error('HiAgent 未返回 SSE 事件流');
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',answer='',ended=false;
 function frame(text){const data=text.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');if(!data)return;let payload=data;while(payload.startsWith('data:'))payload=payload.slice(5).trimStart();const e=JSON.parse(payload);
 if(e.event==='message'&&typeof e.answer==='string')answer+=e.answer;
 if(e.event==='message_replace'&&typeof e.answer==='string')answer=e.answer;
 if(['message_failed','agent_error','interrupted'].includes(e.event))throw new Error('HiAgent 会话失败或需要人工处理');
 if(e.event==='message_end')ended=true;
 }
 try{while(!ended){const {value,done}=await reader.read();buffer+=(done?decoder.decode():decoder.decode(value,{stream:true})).replace(/\r\n/g,'\n');let i;while((i=buffer.indexOf('\n\n'))>=0&&!ended){frame(buffer.slice(0,i));buffer=buffer.slice(i+2);}if(done){if(buffer.trim()&&!ended)frame(buffer);break;}if(buffer.length>2000000||answer.length>1000000)throw new Error('HiAgent 响应过长');}if(!ended||!answer.trim())throw new Error('HiAgent 响应未完整结束');return answer;}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function askHiAgent(env,db,user,question){
 const base=env.HIAGENT_BASE_URL.trim().replace(/\/+$/,'').replace(/\/api\/v1(?:\/(?:create_conversation|chat_query_v2))?$/,'');const parsed=new URL(base);if(parsed.protocol!=='https:')throw new Error('HiAgent 地址必须为 HTTPS');
 const headers={'Content-Type':'application/json','Apikey':env.HIAGENT_API_KEY,'X-APP-User':user};
 const locked=await db.prepare('INSERT INTO ai_sessions(user_id,conversation_id,busy_until) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET busy_until=excluded.busy_until WHERE ai_sessions.busy_until<? RETURNING conversation_id').bind(user,'',Date.now()+190000,Date.now()).first();
 if(!locked)throw new Error('上一条提问仍在处理中，请等待回答');
 try{let conversation=locked.conversation_id;if(!conversation){const r=await fetch(base+'/api/v1/create_conversation',{method:'POST',headers,body:JSON.stringify({ConversationName:'研途保研助手'}),signal:AbortSignal.timeout(30000)});await checkHiAgent(r);conversation=(await r.json()).Conversation?.AppConversationID;if(!conversation)throw new Error('HiAgent 创建会话未返回有效ID');await db.prepare('UPDATE ai_sessions SET conversation_id=? WHERE user_id=?').bind(conversation,user).run();}
 const r=await fetch(base+'/api/v1/chat_query_v2',{method:'POST',headers:{...headers,Accept:'text/event-stream'},body:JSON.stringify({AppConversationID:conversation,Query:question,ResponseMode:'streaming'}),signal:AbortSignal.timeout(180000)});return await collectAnswer(r);
 }finally{await db.prepare('UPDATE ai_sessions SET busy_until=0 WHERE user_id=?').bind(user).run();}
}

