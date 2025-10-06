const express = require("express");
const multer = require("multer");
const minio = require("minio");
const path = require("path");
const app = express();
const port = 3000;

// [SETUP EXPRESS TEMPLATE & STATIC FILES]
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: true })); // Middleware baru untuk POST form

// Konfigurasi MinIO
const minioClient = new minio.Client({
  endPoint: process.env.MINIO_ENDPOINT || "minio-service",
  port: parseInt(process.env.MINIO_PORT) || 9000,
  useSSL: false,
  accessKey: process.env.MINIO_ACCESS_KEY || "minioadmin",
  secretKey: process.env.MINIO_SECRET_KEY || "minioadmin",
});

const bucketName = "uploaded-files";
const upload = multer({ storage: multer.memoryStorage() });

// Fungsi untuk inisialisasi dan retry
function initializeApp() {
  minioClient.makeBucket(bucketName, "us-east-1", (err) => {
    if (err && err.code !== "BucketAlreadyOwnedByYou") {
      if (err.code === "ECONNREFUSED" || err.code === "InvalidAccessKeyId") {
        console.log(
          `[RETRY] Koneksi/Autentikasi MinIO gagal. Mencoba lagi dalam 5 detik.`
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

// =======================================================
// === ROUTE: LIST FILE (READ) ===========================
// =======================================================
app.get("/", (req, res) => {
  let fileList = [];
  const stream = minioClient.listObjects(bucketName, "", true);

  stream.on("data", (obj) => {
    if (obj.name) {
      fileList.push({
        name: obj.name,
        size: (obj.size / 1024).toFixed(2),
        lastModified: obj.lastModified,
      });
    }
  });

  stream.on("error", (err) => {
    console.error("Error listing objects from MinIO:", err);
    res.render("index", {
      files: [],
      message: "Gagal mengambil daftar file.",
      status: "error",
    });
  });

  stream.on("end", () => {
    res.render("index", {
      files: fileList,
      message: "Cloud Storage Project Siap.",
      status: "success",
    });
  });
});

// =======================================================
// === ROUTE: UPLOAD (CREATE/REPLACE) ====================
// =======================================================
app.post("/upload", upload.single("fileToUpload"), (req, res) => {
  if (!req.file) {
    return res.redirect("/?message=Tidak ada file diupload&status=error");
  }

  const file = req.file;
  const metaData = { "Content-Type": file.mimetype };

  // putObject digunakan baik untuk create file baru maupun menimpa (replace) file lama.
  minioClient.putObject(
    bucketName,
    file.originalname,
    file.buffer,
    metaData,
    (err, etag) => {
      if (err) {
        console.error(err);
        return res.redirect(
          `/?message=Upload gagal: ${err.message}&status=error`
        );
      }
      res.redirect(
        `/?message=File ${file.originalname} berhasil diupload/ditimpa.&status=success`
      );
    }
  );
});

// =======================================================
// === ROUTE: DELETE =====================================
// =======================================================
app.post("/delete/:filename", (req, res) => {
  const filename = req.params.filename;

  minioClient.removeObject(bucketName, filename, (err) => {
    if (err) {
      console.error(`Error deleting ${filename}:`, err);
      return res.redirect(`/?message=Hapus gagal: ${err.message}&status=error`);
    }
    res.redirect(`/?message=File ${filename} berhasil dihapus.&status=success`);
  });
});

// =======================================================
// === ROUTE: DOWNLOAD (GET) =============================
// =======================================================
app.get("/download/:filename", (req, res) => {
  const filename = req.params.filename;

  // Membuat URL download yang valid selama 60 detik
  minioClient.presignedGetObject(
    bucketName,
    filename,
    60,
    (err, presignedUrl) => {
      if (err) {
        console.error(`Error generating presigned URL for ${filename}:`, err);
        return res.redirect(
          `/?message=Gagal membuat link download.&status=error`
        );
      }
      // Redirect browser pengguna ke URL yang ditandatangani
      res.redirect(presignedUrl);
    }
  );
});

// Mulai inisialisasi aplikasi
initializeApp();
