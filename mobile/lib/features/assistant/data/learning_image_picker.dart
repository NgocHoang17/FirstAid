import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';

class LearningAttachment {
  const LearningAttachment(this.bytes, this.mime);
  final Uint8List bytes;
  final String mime;
}

/// Read the picker copy into memory, then delete only that app-owned temp file.
/// Gallery originals and files outside the application's cache are preserved.
class LearningImagePicker {
  LearningImagePicker({
    ImagePicker? picker,
    Future<List<Directory>> Function()? temporaryRoots,
  }) : picker = picker ?? ImagePicker(),
       temporaryRoots = temporaryRoots ?? _mobileTemporaryRoots;

  final ImagePicker picker;
  final Future<List<Directory>> Function() temporaryRoots;

  static Future<List<Directory>> _mobileTemporaryRoots() async {
    if (!Platform.isAndroid && !Platform.isIOS) return [];
    return [await getTemporaryDirectory(), Directory.systemTemp];
  }

  Future<LearningAttachment?> pick() async {
    final file = await picker.pickImage(
      source: ImageSource.gallery,
      requestFullMetadata: false,
    );
    return file == null ? null : read(file);
  }

  Future<LearningAttachment> read(XFile file) async {
    try {
      if (await file.length() > 5 * 1024 * 1024) {
        throw const FormatException('Ảnh vượt quá 5 MiB.');
      }
      final bytes = await file.readAsBytes();
      if (bytes.length > 5 * 1024 * 1024) {
        throw const FormatException('Ảnh vượt quá 5 MiB.');
      }
      final type = bytes.length >= 8 && bytes[0] == 137 && bytes[1] == 80
          ? 'image/png'
          : bytes.length >= 3 && bytes[0] == 255 && bytes[1] == 216
          ? 'image/jpeg'
          : null;
      if (type == null) {
        throw const FormatException('Hãy chọn ảnh JPEG hoặc PNG.');
      }
      final buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
      try {
        final descriptor = await ui.ImageDescriptor.encoded(buffer);
        try {
          if (descriptor.width * descriptor.height > 16000000) {
            throw const FormatException('Ảnh vượt quá 16 triệu điểm ảnh.');
          }
        } finally {
          descriptor.dispose();
        }
      } finally {
        buffer.dispose();
      }
      return LearningAttachment(bytes, type);
    } finally {
      await discard(file);
    }
  }

  Future<void> discard(XFile file) async {
    try {
      final target = File(file.path);
      if (!await target.exists()) return;
      final resolved = await target.resolveSymbolicLinks();
      for (final directory in await temporaryRoots()) {
        if (!await directory.exists()) continue;
        final root = await directory.resolveSymbolicLinks();
        if (resolved.startsWith('$root${Platform.pathSeparator}')) {
          // Never recursively delete a directory or follow a link outside cache.
          await target.delete();
          return;
        }
      }
    } on FileSystemException {
      // The OS may already have removed a temporary file. No path is logged.
    }
  }

  Future<void> discardLostImages() async {
    if (!Platform.isAndroid) return;
    try {
      final lost = await picker.retrieveLostData();
      for (final file in lost.files ?? <XFile>[]) {
        await discard(file);
      }
    } catch (_) {
      // Never restore or upload an image from an interrupted conversation.
    }
  }
}
