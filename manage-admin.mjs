import {database} from './local-db.mjs';
const email=process.argv[2]?.trim().toLowerCase();if(!email)throw Error('用法：node manage-admin.mjs 已注册的邮箱');const db=database('.local/campus.sqlite');const r=db.sqlite.prepare("UPDATE accounts SET role='admin' WHERE email=?").run(email);console.log(r.changes?'已设置为管理员，请重新打开管理中心':'未找到此邮箱，请先注册');
