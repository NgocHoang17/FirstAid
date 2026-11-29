import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/assistant/data/assistant_cubit.dart';
import 'package:mobile/features/assistant/data/citation_service.dart';
import 'package:mobile/features/assistant/presentation/assistant_page.dart';
import 'package:mobile/features/assistant/presentation/chat_sources_view.dart';
import 'support/mobile_fakes.dart';

final source = <String, dynamic>{
  'id': 'source',
  'revision': 2,
  'is_active': true,
  'title': 'Tài liệu kiểm thử',
  'publisher': 'Đơn vị kiểm thử',
  'media_type': 'PDF',
  'page_count': 100,
  'original_url': 'https://example.org/manual.pdf',
};
Map<String, dynamic> article() => {
  'id': 'article',
  'content_revision': 3,
  'status': 'PUBLISHED',
  'content_checked': true,
  'age_group': 'ADULT',
  'references': [
    {'source_id': 'source', 'page_start': 10, 'page_end': 12},
  ],
};
ChatCitation citation() => ChatCitation({
  'id': 'c1',
  'source_id': 'source',
  'source_revision': 2,
  'source_title': 'Tài liệu kiểm thử',
  'evidence_id': 'e1',
  'page_start': 10,
  'page_end': 11,
  'article_id': 'article',
  'article_revision': 3,
});

void main() {
  test(
    'citation verification rejects changed sources, withdrawn articles, wrong age and unrelated pages',
    () async {
      final api = FakeApi();
      var currentSource = {...source};
      var currentArticle = article();
      api.onGet = (path, _, _) async => response(
        path.startsWith('/sources/') ? currentSource : currentArticle,
      );
      expect(
        (await verifyCitation(api, citation(), 'ADULT'))['title'],
        source['title'],
      );
      currentSource['revision'] = 3;
      await expectLater(
        verifyCitation(api, citation(), 'ADULT'),
        throwsA(isA<StaleCitation>()),
      );
      currentSource = {...source};
      currentArticle['status'] = 'DRAFT';
      await expectLater(
        verifyCitation(api, citation(), 'ADULT'),
        throwsA(isA<StaleCitation>()),
      );
      currentArticle = article();
      await expectLater(
        verifyCitation(api, citation(), 'CHILD'),
        throwsA(isA<StaleCitation>()),
      );
      final outside = citation()..json['page_start'] = 1;
      await expectLater(
        verifyCitation(api, outside, 'ADULT'),
        throwsA(isA<StaleCitation>()),
      );
      expect(
        sourceUri({...source, 'original_url': 'javascript:alert(1)'}),
        isNull,
      );
      expect(
        sourceUri({
          ...source,
          'original_url': 'https://user:secret@example.org',
        }),
        isNull,
      );
    },
  );
  testWidgets(
    'source panel fits large text and checks revisions again before opening a document',
    (tester) async {
      tester.view.physicalSize = const Size(320, 900);
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final api = FakeApi();
      var changed = false;
      var launches = 0;
      api.onGet = (path, _, _) async => response(
        path.startsWith('/sources/')
            ? {...source, if (changed) 'revision': 99}
            : article(),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: ChatSourcesView(
            citations: [citation()],
            api: api,
            age: 'ADULT',
            openUrl: (_) async {
              launches++;
              return true;
            },
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Trang 10–11 · Phiên bản nguồn 2'), findsOneWidget);
      expect(tester.takeException(), isNull);
      changed = true;
      await tester.scrollUntilVisible(find.text('Mở tài liệu gốc'), 250);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mở tài liệu gốc'));
      await tester.pumpAndSettle();
      expect(launches, 0);
      expect(find.textContaining('đã thay đổi hay bị gỡ'), findsOneWidget);
      expect(find.text('Mở tài liệu gốc'), findsNothing);
    },
  );
  testWidgets('removed and unreachable sources never offer an external link', (
    tester,
  ) async {
    for (final removed in [false, true]) {
      final api = FakeApi();
      api.onGet = (path, _, _) async {
        if (!removed) throw StateError('offline');
        throw DioException(
          requestOptions: RequestOptions(path: path),
          response: Response(requestOptions: RequestOptions(), statusCode: 404),
        );
      };
      await tester.pumpWidget(
        MaterialApp(
          home: ChatSourcesView(
            key: ValueKey(removed),
            citations: [citation()],
            api: api,
            age: 'ADULT',
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Mở tài liệu gốc'), findsNothing);
      expect(find.text('Kiểm tra lại nguồn'), findsOneWidget);
    }
  });
  testWidgets('an answered chat exposes the citation page', (tester) async {
    final api = FakeApi()
      ..onGet = (path, _, _) async =>
          response(path.startsWith('/sources/') ? source : article());
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ChatReplyView(
            turn: ChatTurn(
              'Câu hỏi kiểm thử',
              'ADULT',
              reply: ChatReply(
                status: ChatStatus.answered,
                blocks: ['Nội dung kiểm thử'],
                citations: [citation()],
              ),
            ),
            api: api,
            onKnowledge: () {},
          ),
        ),
      ),
    );
    await tester.tap(find.text('Xem nguồn câu trả lời (1)'));
    await tester.pumpAndSettle();
    expect(find.byType(ChatSourcesView), findsOneWidget);
    expect(find.text('Mở tài liệu gốc'), findsOneWidget);
  });
}
