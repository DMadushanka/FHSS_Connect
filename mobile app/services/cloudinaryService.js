// Simple Cloudinary upload helper using unsigned upload preset.
// Configure `CLOUDINARY_CLOUD_NAME` and `CLOUDINARY_UPLOAD_PRESET` before use.
// For security, prefer using an unsigned preset restricted to allowed origins,
// or perform uploads from a trusted backend that signs requests.

const CLOUDINARY_CLOUD_NAME = 'du54q3nft'; // e.g. 'my-cloud'
const CLOUDINARY_UPLOAD_PRESET = 'UniHBooking';

export const uploadImageToCloudinary = async (localUri) => {
  if (!CLOUDINARY_CLOUD_NAME || CLOUDINARY_CLOUD_NAME.startsWith('<')) {
    throw new Error('Cloudinary cloud name not configured. Set CLOUDINARY_CLOUD_NAME in services/cloudinaryService.js');
  }
  if (!CLOUDINARY_UPLOAD_PRESET || CLOUDINARY_UPLOAD_PRESET.startsWith('<')) {
    throw new Error('Cloudinary upload preset not configured. Set CLOUDINARY_UPLOAD_PRESET in services/cloudinaryService.js');
  }

  try {
    if (!localUri) {
      throw new Error('No image URI provided to uploadImageToCloudinary');
    }
    // React Native/Expo: send file as form field with { uri, name, type }
    const formData = new FormData();

    // derive a filename
    // normalize localUri if it's an object with a `uri` property
    const uri = typeof localUri === 'string' ? localUri : (localUri.uri || null);
    if (!uri) throw new Error('Invalid image URI provided to uploadImageToCloudinary');
    const uriParts = uri.split('/');
    const filename = uriParts[uriParts.length - 1] || `photo_${Date.now()}.jpg`;

    // basic mime detection from extension
    const extMatch = filename.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    let mimeType = 'image/jpeg';
    if (ext === 'png') mimeType = 'image/png';
    else if (ext === 'webp') mimeType = 'image/webp';
    else if (ext === 'heic' || ext === 'heif') mimeType = 'image/heic';

    // Append file with uri object expected by RN fetch
    formData.append('file', { uri, name: filename, type: mimeType });
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);

    const url = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/upload`;
    const uploadRes = await fetch(url, {
      method: 'POST',
      body: formData,
      // Do not set Content-Type header; let fetch set the multipart boundary
      headers: {
        Accept: 'application/json',
      }
    });

    if (!uploadRes.ok) {
      const text = await uploadRes.text();
      throw new Error(`Cloudinary upload failed: ${uploadRes.status} ${text}`);
    }

    const data = await uploadRes.json();
    return data.secure_url || data.url;
  } catch (error) {
    console.error('uploadImageToCloudinary error', error);
    // provide a clearer error message for network issues
    if (error.message && error.message.includes('Network request failed')) {
      throw new Error('Network request failed while uploading image. Check device network and simulator settings.');
    }
    throw error;
  }
};

export default uploadImageToCloudinary;
