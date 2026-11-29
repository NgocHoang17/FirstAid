import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mobile/features/assistant/data/learning_image_picker.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory scratch, cache;
  late LearningImagePicker reader;
  setUp(() async {
    scratch = await Directory.systemTemp.createTemp('firstaid-image-test-');
    cache = await Directory('${scratch.path}/cache').create();
    reader = LearningImagePicker(temporaryRoots: () async => [cache]);
  });
  tearDown(() => scratch.delete(recursive: true));

  test(
    'preview stays in memory after removing only the picker cache copy',
    () async {
      final original = File('assets/illustrations/cool_burn.png');
      final bytes = await original.readAsBytes();
      final copy = await File('${cache.path}/selected.png').writeAsBytes(bytes);
      final unrelated = await File('${cache.path}/other.png')
          .writeAsBytes(bytes);
      final selected = await reader.read(XFile(copy.path));
      expect(selected.mime, 'image/png');
      expect(selected.bytes, bytes);
      expect(await copy.exists(), false);
      expect(await original.exists(), true);
      expect(await unrelated.exists(), true);
    },
  );

  test('invalid and oversized files are also removed on failure', () async {
    for (final bytes in [
      Uint8List.fromList([1, 2, 3]),
      Uint8List(5242881),
    ]) {
      final copy = await File('${cache.path}/invalid.png').writeAsBytes(bytes);
      await expectLater(reader.read(XFile(copy.path)), throwsFormatException);
      expect(await copy.exists(), false);
    }
  });

  test('corrupt encoded image is removed when the decoder throws', () async {
    final copy = await File('${cache.path}/corrupt.png')
        .writeAsBytes([137, 80, 78, 71, 0, 0, 0, 0]);
    await expectLater(reader.read(XFile(copy.path)), throwsA(anything));
    expect(await copy.exists(), false);
  });

  test(
    'outside paths and parent traversal never delete the gallery original',
    () async {
      final original = await File('${scratch.path}/original.png')
          .writeAsString('original');
      await reader.discard(XFile('${cache.path}/../original.png'));
      expect(await original.readAsString(), 'original');
      await reader.discard(XFile('${cache.path}/missing.png'));
    },
  );
}
