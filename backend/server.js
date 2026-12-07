// const express=require('express');const app=express();app.get('/api/test',(req,res)=>res.json({ok:true}));app.listen(5000);
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const app = express();
const path = require('path');
const fs = require('fs');
app.use(express.json({ limit: '50mb' }));

// ✅ Serve static uploads
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(express.urlencoded({ limit: '50mb', extended: true, parameterLimit: 100000 }));

console.log('FRONTEND_URL =', process.env.FRONTEND_URL);

const ALLOWED_ORIGINS = [
  'http://198.38.86.85',
  'http://localhost:4040',
  'http://198.38.86.85:4040',
  'http://saralsamadhan.in',
  'https://saralsamadhan.in',
  'http://erp.saralsamadhan.in',
  'https://erp.saralsamadhan.in',
  'http://cargoyaan.saralsamadhan.in',
  'https://cargoyaan.saralsamadhan.in',
  process.env.FRONTEND_URL
];

// CORS configuration
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const isAllowed = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/192\.168\.\d+\.\d+(:\d+)?$/.test(origin);
    callback(isAllowed ? null : new Error('Not allowed by CORS'), isAllowed);
  },
  credentials: true
}));


//app.use(cors(corsOptions));
// app.use(cors('*'));

// Initialize DB connection
require('./config/db');

// Start all GPS cron jobs
const { initCronJobs } = require('./common/cronJobs');
initCronJobs();


// ✅ ROOT using process.cwd()
const ROOT_DIR = process.cwd();

// ✅ Load all routes dynamically
const normalizedPath = path.join(__dirname, "routes");

fs.readdirSync(normalizedPath).forEach((file) => {
  if (file.endsWith("routes.js")) {
    const route = require(path.join(normalizedPath, file));
    app.use('/app',route);
  }
});

fs.readdirSync(normalizedPath).forEach((file) => {
  if (file.endsWith("api.route.js")) {
    const route = require(path.join(normalizedPath, file));
    app.use('/api',route);
  }
});


app.use('/', (req, res) => {
  res.send('Backend API is running !');
});


const PORT = process.env.PORT;

app.listen(PORT, () => {
  // console.log(JSON.stringify(process.env));
  console.log(`Server running on port ${PORT}`);
});