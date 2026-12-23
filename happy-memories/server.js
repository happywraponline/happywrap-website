require('dotenv').config();
const express = require('express');
const session = require('express-session');
const Database = require('better-sqlite3');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
const UPLOADS = path.join(ROOT, 'uploads');
fs.mkdirSync(DATA, {recursive:true}); fs.mkdirSync(UPLOADS, {recursive:true});
const db = new Database(path.join(DATA, 'happy-memories.sqlite'));
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, category TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL, compare_price INTEGER, image TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, stock INTEGER NOT NULL DEFAULT 100, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, order_number TEXT NOT NULL UNIQUE, customer_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, city TEXT NOT NULL, pincode TEXT NOT NULL, notes TEXT DEFAULT '', subtotal INTEGER NOT NULL, shipping INTEGER NOT NULL, total INTEGER NOT NULL, payment_method TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'New', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER, product_name TEXT NOT NULL, quantity INTEGER NOT NULL, unit_price INTEGER NOT NULL, custom_data TEXT DEFAULT '{}');
`);
const count = db.prepare('SELECT COUNT(*) n FROM products').get().n;
if (!count) {
 const seed = db.prepare('INSERT INTO products (name,slug,category,description,price,compare_price,image,stock) VALUES (?,?,?,?,?,?,?,?)');
 [
 ['Your Photo, Your Magnet','your-photo-magnet','Photo Fridge Magnets','Turn a favourite photograph into a little everyday keepsake. Upload your photo and personalise the crop.',99,129,'https://images.unsplash.com/photo-1511895426328-dc8714191300?w=900&q=85',250],
 ['Mini Memory Set – 4','mini-memory-set-4','Photo Fridge Magnets','Four little moments, one lovely set. A thoughtful gift for family and friends.',349,399,'https://images.unsplash.com/photo-1511988617509-a57c8a288659?w=900&q=85',120],
 ['The Memory Set – 6','memory-set-6','Photo Fridge Magnets','A curated set of six personalised photo magnets for your favourite memories.',499,599,'https://images.unsplash.com/photo-1511895426328-dc8714191300?w=900&q=85',100],
 ['Islamic Blessings Magnet','islamic-blessings','Islamic Collection','A meaningful decorative keepsake featuring elegant Islamic-inspired artwork.',149,179,'https://images.unsplash.com/photo-1609599006353-e629aaabfeae?w=900&q=85',80],
 ['Little Love Gift Box','little-love-box','Personalised Gifts','A sweet personalised gift box made for the people who make life special.',699,799,'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?w=900&q=85',40],
 ['Custom Name Desk Keepsake','name-desk-keepsake','3D Printed Gifts','A personalised name keepsake for desks, shelves and thoughtful gifting.',299,349,'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?w=900&q=85',60]
 ].forEach(p=>seed.run(...p));
}
const adminEmail = process.env.ADMIN_EMAIL || 'admin@happymemories.local';
const adminPassword = process.env.ADMIN_PASSWORD || 'HappyMemories@123';
app.use(express.json({limit:'12mb'}));
app.use(express.urlencoded({extended:true}));
app.use(session({secret:process.env.SESSION_SECRET || 'local-dev-change-this-secret',resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',secure:false,maxAge:1000*60*60*8}}));
app.use('/uploads',express.static(UPLOADS));
app.use(express.static(path.join(ROOT,'public')));
const storage = multer.diskStorage({destination:(_,__,cb)=>cb(null,UPLOADS),filename:(_,file,cb)=>cb(null,Date.now()+'-'+crypto.randomBytes(5).toString('hex')+path.extname(file.originalname).toLowerCase())});
const upload = multer({storage,limits:{fileSize:8*1024*1024},fileFilter:(_,file,cb)=>cb(null,/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype))});
const money = n => Math.max(0,Math.round(Number(n)||0));
const slugify = s => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+crypto.randomBytes(2).toString('hex');
const adminOnly = (req,res,next)=>req.session.admin?next():res.status(401).json({error:'Please sign in as administrator.'});
app.get('/api/store',(_,res)=>res.json({name:'Happy Memories',tagline:'Every little moment deserves to be remembered.',currency:'INR',shipping:49,freeShippingAt:799}));
app.get('/api/products',(req,res)=>{const {category,q}=req.query;let sql='SELECT * FROM products WHERE active=1';const args=[];if(category&&category!=='All'){sql+=' AND category=?';args.push(category)}if(q){sql+=' AND (name LIKE ? OR description LIKE ?)';args.push('%'+q+'%','%'+q+'%')}res.json(db.prepare(sql+' ORDER BY id DESC').all(...args));});
app.get('/api/products/:id',(req,res)=>{const p=db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(req.params.id);p?res.json(p):res.status(404).json({error:'Product not found'});});
app.post('/api/orders',(req,res)=>{
 const {customer,items,paymentMethod='cod'}=req.body||{};
 if(!customer||!customer.name||!customer.email||!customer.phone||!customer.address||!customer.city||!customer.pincode||!Array.isArray(items)||!items.length)return res.status(400).json({error:'Please complete all required checkout fields.'});
 if(!['cod','upi_manual'].includes(paymentMethod))return res.status(400).json({error:'Unsupported payment method.'});
 const clean=[];let subtotal=0;
 for(const item of items){const p=db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(Number(item.productId));const qty=Math.max(1,Math.min(30,Number(item.quantity)||1));if(!p)return res.status(400).json({error:'A product in your cart is no longer available.'});if(p.stock<qty)return res.status(400).json({error:`Only ${p.stock} units left for ${p.name}.`});clean.push({p,qty,customData:item.customData||{}});subtotal+=p.price*qty;}
 const shipping=subtotal>=799?0:49,total=subtotal+shipping;const orderNo='HM-'+Date.now().toString().slice(-8)+'-'+crypto.randomBytes(2).toString('hex').toUpperCase();
 const create=db.transaction(()=>{const r=db.prepare('INSERT INTO orders (order_number,customer_name,email,phone,address,city,pincode,notes,subtotal,shipping,total,payment_method) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(orderNo,String(customer.name).trim(),String(customer.email).trim(),String(customer.phone).trim(),String(customer.address).trim(),String(customer.city).trim(),String(customer.pincode).trim(),String(customer.notes||''),subtotal,shipping,total,paymentMethod);const ins=db.prepare('INSERT INTO order_items (order_id,product_id,product_name,quantity,unit_price,custom_data) VALUES (?,?,?,?,?,?)');const dec=db.prepare('UPDATE products SET stock=stock-? WHERE id=?');clean.forEach(x=>{ins.run(r.lastInsertRowid,x.p.id,x.p.name,x.qty,x.p.price,JSON.stringify(x.customData));dec.run(x.qty,x.p.id)});return r.lastInsertRowid;});
 const id=create();res.status(201).json({ok:true,orderNumber:orderNo,total,shipping,orderId:id,message:paymentMethod==='cod'?'Order placed. Pay when it is delivered.':'Order placed. Please complete the UPI payment and share the reference with the store.'});
});
app.post('/api/admin/login',(req,res)=>{const {email,password}=req.body||{};if(email===adminEmail&&password===adminPassword){req.session.admin=true;return res.json({ok:true})}res.status(401).json({error:'Email or password is incorrect.'});});
app.post('/api/admin/logout',adminOnly,(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/admin/me',adminOnly,(_,res)=>res.json({email:adminEmail}));
app.get('/api/admin/dashboard',adminOnly,(_,res)=>{const stats={products:db.prepare('SELECT COUNT(*) n FROM products').get().n,orders:db.prepare('SELECT COUNT(*) n FROM orders').get().n,revenue:db.prepare("SELECT COALESCE(SUM(total),0) n FROM orders WHERE status!='Cancelled'").get().n,newOrders:db.prepare("SELECT COUNT(*) n FROM orders WHERE status='New'").get().n};const orders=db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 30').all().map(o=>({...o,items:db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)}));res.json({stats,orders,products:db.prepare('SELECT * FROM products ORDER BY id DESC').all()});});
app.post('/api/admin/products',adminOnly,upload.single('image'),(req,res)=>{const b=req.body; if(!b.name||!b.category||!Number.isFinite(Number(b.price)))return res.status(400).json({error:'Name, category and valid price are required.'});const image=req.file?'/uploads/'+req.file.filename:(b.image||'');const slug=slugify(b.name);const r=db.prepare('INSERT INTO products (name,slug,category,description,price,compare_price,image,stock,active) VALUES (?,?,?,?,?,?,?,?,?)').run(b.name,slug,b.category,b.description||'',money(b.price),b.comparePrice?money(b.comparePrice):null,image,money(b.stock??100),b.active==='false'?0:1);res.status(201).json(db.prepare('SELECT * FROM products WHERE id=?').get(r.lastInsertRowid));});
app.put('/api/admin/products/:id',adminOnly,upload.single('image'),(req,res)=>{const old=db.prepare('SELECT * FROM products WHERE id=?').get(req.params.id);if(!old)return res.status(404).json({error:'Product not found.'});const b=req.body;db.prepare('UPDATE products SET name=?,category=?,description=?,price=?,compare_price=?,image=?,stock=?,active=? WHERE id=?').run(b.name||old.name,b.category||old.category,b.description??old.description,money(b.price??old.price),b.comparePrice?money(b.comparePrice):null,req.file?'/uploads/'+req.file.filename:(b.image??old.image),money(b.stock??old.stock),b.active==='false'?0:1,old.id);res.json(db.prepare('SELECT * FROM products WHERE id=?').get(old.id));});
app.delete('/api/admin/products/:id',adminOnly,(req,res)=>{db.prepare('UPDATE products SET active=0 WHERE id=?').run(req.params.id);res.json({ok:true});});
app.patch('/api/admin/orders/:id',adminOnly,(req,res)=>{const allowed=['New','Processing','Shipped','Delivered','Cancelled'];if(!allowed.includes(req.body.status))return res.status(400).json({error:'Invalid status.'});db.prepare('UPDATE orders SET status=? WHERE id=?').run(req.body.status,req.params.id);res.json({ok:true});});
app.get('*',(_,res)=>res.sendFile(path.join(ROOT,'public','index.html')));
app.listen(PORT,()=>console.log(`Happy Memories is running at http://localhost:${PORT}`));
