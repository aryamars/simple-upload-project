const express = require("express");
const multer = require("multer");
const minio = require("minio");
const path = require("path"); // Baru: Untuk mengelola path file
const app = express();
const port = 3000;

// [SETUP EXPRESS TEMPLATE & STATIC FILES]
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public"))); // Menggunakan folder public untuk CSS/JS

// Konfigurasi MinIO (Ambil dari Environment Variables)
const minioClient = new minio.Client({
  endPoint: process.env.MINIO_ENDPOINT || "minio-service",
  port: parseInt(process.env.MINIO_PORT) || 9000,
  useSSL: false,
  accessKey: process.env.MINIO_ACCESS_KEY || "minioadmin",
  secretKey: process.env.MINIO_SECRET_KEY || "minioadmin",
});

const bucketName = "uploaded-files";
const upload = multer({ storage: multer.memoryStorage() });

// Fungsi untuk inisialisasi dan retry (Sama seperti sebelumnya)
function initializeApp() {
  minioClient.makeBucket(bucketName, "us-east-1", (err) => {
    if (err && err.code !== "BucketAlreadyOwnedByYou") {
      // Error Kritis (Koneksi/Autentikasi Gagal)
      if (err.code === "ECONNREFUSED" || err.code === "InvalidAccessKeyId") {
        console.log(
          `[RETRY] Koneksi ke MinIO gagal. Mencoba lagi dalam 5 detik.`
        );
        setTimeout(initializeApp, 5000);
        return;
      }
    }

    console.log(`Bucket '${bucketName}' siap. Server Express dimulai.`);

    app.listen(port, () => {
      console.log(`Aplikasi berjalan di port ${port} (di dalam container)`);
    });
  });
}

// [ROUTE UTAMA - MENAMPILKAN DAFTAR FILE]
app.get("/", (req, res) => {
  let fileList = [];

  // Mengambil daftar objek dari MinIO
  const stream = minioClient.listObjects(bucketName, "", true);

  stream.on("data", (obj) => {
    if (obj.name) {
      fileList.push({
        name: obj.name,
        size: (obj.size / 1024).toFixed(2), // Ukuran dalam KB
        lastModified: obj.lastModified,
      });
    }
  });

  stream.on("error", (err) => {
    console.error("Error listing objects from MinIO:", err);
    // Tetap tampilkan halaman meskipun daftar file gagal diambil
    res.render("index", { files: [], message: "Gagal mengambil daftar file." });
  });

  stream.on("end", () => {
    // Render file EJS dengan data daftar file
    res.render("index", {
      files: fileList,
      message: "Upload file ke MinIO Cloud Storage.",
    });
  });
});

// ROUTE: POST Upload (Sedikit diubah untuk redirect)
app.post("/upload", upload.single("fileToUpload"), (req, res) => {
  if (!req.file) {
    return res.status(400).send("Tidak ada file diupload.");
  }

  const file = req.file;
  const metaData = { "Content-Type": file.mimetype };

  // Upload file ke MinIO
  minioClient.putObject(
    bucketName,
    file.originalname,
    file.buffer,
    metaData,
    (err, etag) => {
      if (err) {
        console.error(err);
        return res.status(500).send("Error uploading file ke MinIO.");
      }
      // Redirect kembali ke halaman utama setelah sukses
      res.redirect("/");
    }
  );
});

// Mulai inisialisasi aplikasi
initializeApp();
