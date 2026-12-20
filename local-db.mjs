import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
export function database(file=':memory:'){
 const sqlite=new DatabaseSync(file);sqlite.exec('PRAGMA foreign_keys=ON');
 sqlite.exec('CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)');
 for(const name of fs.readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort()){
  if(sqlite.prepare('SELECT name FROM local_migrations WHERE name=?').get(name))continue;
  const exists=name.startsWith('0000')?sqlite.prepare("SELECT name FROM sqlite_master WHERE name='users'").get():name.startsWith('0001')?sqlite.prepare("SELECT name FROM sqlite_master WHERE name='ai_sessions'").get():false;
  sqlite.exec('BEGIN');try{if(!exists)sqlite.exec(fs.readFileSync('drizzle/'+name,'utf8'));sqlite.prepare('INSERT INTO local_migrations VALUES(?)').run(name);sqlite.exec('COMMIT')}catch(e){sqlite.exec('ROLLBACK');throw e}
 }
 return {sqlite,prepare(sql){let args=[];const stmt=sqlite.prepare(sql);return {bind(...v){args=v;return this},async run(){stmt.run(...args);return {success:true}},async first(){return stmt.get(...args)||null},async all(){return {results:stmt.all(...args)}}}},async batch(statements){sqlite.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}};
}
