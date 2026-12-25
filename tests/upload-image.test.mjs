import test from "node:test";
import assert from "node:assert/strict";
import {
  IMAGE_FILE_ACCEPT,
  imageFormat,
  MAX_IMAGE_BYTES,
  prepareUploadImage,
} from "../src/upload-image.ts";

test("HEIC downloads are recognized without a MIME type, including compatible ISO-BMFF brands", async () => {
  const header = new Uint8Array(32);
  header.set(new TextEncoder().encode("ftypmif1"), 4);
  header.set(new TextEncoder().encode("heic"), 16);
  assert.equal(
    await imageFormat(
      new File([header], "drive-download", {
        type: "application/octet-stream",
      }),
    ),
    "image/heic",
  );
  assert.equal(
    await imageFormat(new File([header], "photo.HEIC")),
    "image/heic",
  );
  assert.match(IMAGE_FILE_ACCEPT, /\.heic/);
  assert.match(IMAGE_FILE_ACCEPT, /\.heif/);
});

test("a browser-transcoded JPEG retains its bytes even when the filename still ends in HEIC", async () => {
  const bytes = new Uint8Array([255, 216, 255, 224, 0, 16]);
  const file = new File([bytes], "IMG_1000.HEIC", { type: "image/jpeg" });
  assert.equal(await imageFormat(file), "image/jpeg");
  assert.equal(
    await prepareUploadImage(file, () => assert.fail("No conversion needed")),
    file,
  );
  const download = await prepareUploadImage(new File([bytes], "download.jpg"));
  assert.equal(download.type, "image/jpeg");
  assert.deepEqual(new Uint8Array(await download.arrayBuffer()), bytes);
});

test("unsupported and oversized files fail before starting any conversion or upload", async () => {
  await assert.rejects(
    prepareUploadImage(new File(["not a photo"], "file.txt")),
    /JPEG, PNG, WebP, HEIC, or HEIF/,
  );
  await assert.rejects(
    prepareUploadImage(
      new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], "huge.heic"),
      () => assert.fail("Oversized files must not be decoded"),
    ),
    /smaller than 12 MB/,
  );
});
