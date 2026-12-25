export const IMAGE_FILE_ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,image/heic-sequence,image/heif-sequence,.jpg,.jpeg,.png,.webp,.heic,.heif";
export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

const conversionError =
  "This HEIC photo couldn’t be converted. Try downloading it as JPEG, or choose another photo.";

function convertHeic(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./heic-worker.ts", import.meta.url), {
      type: "module",
    });
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    const timer = setTimeout(() => {
      finish();
      reject(new Error(conversionError));
    }, 90_000);
    worker.onmessage = (
      event: MessageEvent<{ blob?: Blob; error?: string }>,
    ) => {
      finish();
      if (event.data.blob) resolve(event.data.blob);
      else reject(new Error(conversionError));
    };
    worker.onerror = () => {
      finish();
      reject(new Error(conversionError));
    };
    worker.postMessage(file);
  });
}

// Read file signatures because downloads may omit or misidentify the MIME type.
export async function imageFormat(file: File): Promise<string | null> {
  const header = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff)
    return "image/jpeg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => header[i] === v))
    return "image/png";
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...header.slice(start, end));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp") {
    const brands = [ascii(8, 12)];
    for (let offset = 16; offset + 4 <= header.length; offset += 4)
      brands.push(ascii(offset, offset + 4));
    if (
      brands.some((brand) =>
        /^(heic|heix|hevc|hevx|heim|heis|hevm|hevs)$/.test(brand),
      )
    )
      return "image/heic";
  }
  if (
    /^image\/hei[cf](?:-sequence)?$/i.test(file.type) ||
    /\.hei[cf]$/i.test(file.name)
  )
    return "image/heic";
  return null;
}

export async function prepareUploadImage(
  file: File,
  onConverting: () => void = () => {},
): Promise<File> {
  if (file.size > MAX_IMAGE_BYTES)
    throw new Error("Please choose an image smaller than 12 MB.");
  const format = await imageFormat(file);
  if (!format)
    throw new Error("Please choose a JPEG, PNG, WebP, HEIC, or HEIF image.");
  if (format !== "image/heic") {
    if (file.type === format) return file;
    return new File([file], file.name, {
      type: format,
      lastModified: file.lastModified,
    });
  }
  onConverting();
  let jpeg: Blob;
  try {
    jpeg = await convertHeic(file);
  } catch {
    throw new Error(conversionError);
  }
  if (jpeg.size > MAX_IMAGE_BYTES)
    throw new Error(
      "The converted photo is larger than 12 MB. Please choose a smaller photo.",
    );
  if (!jpeg.size || jpeg.type !== "image/jpeg")
    throw new Error(conversionError);
  return new File([jpeg], file.name.replace(/\.[^.]+$/, "") + ".jpg", {
    type: "image/jpeg",
    lastModified: file.lastModified,
  });
}
