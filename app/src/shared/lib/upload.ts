import * as ImagePicker from 'expo-image-picker';

import { request } from './api';

export type UploadedImage = { path: string; url: string };

/** 上传单张图片到 /api/upload/image（存 uploads/forum/），返回相对路径与可访问 URL */
export async function uploadImageAsset(asset: ImagePicker.ImagePickerAsset): Promise<UploadedImage> {
  const form = new FormData();
  const anyAsset = asset as any;
  if (anyAsset.file) {
    form.append('image', anyAsset.file);
  } else {
    form.append('image', {
      uri: asset.uri,
      name: anyAsset.fileName || `img-${Date.now()}.jpg`,
      type: anyAsset.mimeType || 'image/jpeg',
    } as any);
  }
  return request<UploadedImage>('/upload/image', { method: 'POST', form, timeout: 60000 });
}

/** 从相册选图（可多选），只负责选不负责传 */
export async function pickImages(limit: number): Promise<ImagePicker.ImagePickerAsset[]> {
  if (limit <= 0) return [];
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('需要相册权限才能选择图片');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.8,
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
  });
  if (result.canceled || !result.assets?.length) return [];
  return result.assets.slice(0, limit);
}
