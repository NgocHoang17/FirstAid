import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/network/app_services.dart';
import '../../../core/widgets/feature_widgets.dart';
import '../data/assistant_cubit.dart';
import '../data/citation_service.dart';
import '../../first_aid/presentation/quick_aid_pages.dart' show AidScaffold;

class ChatSourcesView extends StatelessWidget {
  const ChatSourcesView({
    required this.citations,
    required this.api,
    this.age,
    this.openUrl,
    super.key,
  });
  final List<ChatCitation> citations;
  final PublicApi api;
  final String? age;
  final Future<bool> Function(Uri)? openUrl;
  @override
  Widget build(BuildContext context) => AidScaffold(
    title: 'Nguồn câu trả lời',
    children: [
      const Text(
        'Nguồn và phiên bản được kiểm tra lại với máy chủ. Khi mất mạng, không thể xác nhận nguồn còn hiệu lực.',
      ),
      sectionGap,
      for (final citation in citations)
        _CitationCard(
          key: ValueKey(citation.id),
          citation: citation,
          api: api,
          age: age,
          openUrl: openUrl,
        ),
    ],
  );
}

class _CitationCard extends StatefulWidget {
  const _CitationCard({
    required this.citation,
    required this.api,
    this.age,
    this.openUrl,
    super.key,
  });
  final ChatCitation citation;
  final PublicApi api;
  final String? age;
  final Future<bool> Function(Uri)? openUrl;
  @override
  State<_CitationCard> createState() => _CitationCardState();
}

class _CitationCardState extends State<_CitationCard> {
  Map<String, dynamic>? source;
  String? issue;
  bool loading = true;
  @override
  void initState() {
    super.initState();
    verify();
  }

  Future<void> verify({bool open = false}) async {
    setState(() {
      loading = true;
      issue = null;
      source = null;
    });
    try {
      final current = await verifyCitation(
        widget.api,
        widget.citation,
        widget.age,
      );
      if (!mounted) {
        return;
      }
      if (open) {
        final uri = sourceUri(current);
        if (uri == null) {
          throw const FormatException('No source URL');
        }
        final launched =
            await (widget.openUrl?.call(uri) ??
                launchUrl(uri, mode: LaunchMode.externalApplication));
        if (!launched) {
          throw const FormatException('Cannot open source');
        }
      }
      if (mounted) {
        setState(() => source = current);
      }
    } catch (error) {
      final stale =
          error is StaleCitation ||
          error is DioException &&
              {404, 410}.contains(error.response?.statusCode);
      if (mounted) {
        setState(
          () => issue = stale
              ? 'Nguồn hoặc bài viết đã thay đổi hay bị gỡ. Hãy cập nhật nội dung và hỏi lại để nhận nguồn mới.'
              : 'Chưa thể kiểm tra hoặc mở nguồn. Kiểm tra kết nối rồi thử lại.',
        );
      }
    } finally {
      if (mounted) {
        setState(() => loading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.citation.json;
    final page = c['page_start'] == null
        ? 'Tài liệu web'
        : 'Trang ${c['page_start']}${c['page_end'] != c['page_start'] ? '–${c['page_end']}' : ''}';
    return Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                source?['title'] as String? ??
                    c['source_title'] as String? ??
                    'Nguồn tham chiếu',
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 18,
                ),
              ),
              Text('$page · Phiên bản nguồn ${widget.citation.revision}'),
              if (loading)
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: Center(
                    child: CircularProgressIndicator(
                      semanticsLabel: 'Đang kiểm tra nguồn',
                    ),
                  ),
                ),
              if (source != null) ...[
                Text('Biên soạn: ${source!['publisher']}'),
                if (source!['publication_year'] != null)
                  Text('Năm xuất bản: ${source!['publication_year']}'),
                const Text(
                  'Nguồn và bài tham chiếu còn hiệu lực tại lần kiểm tra này.',
                ),
                if (sourceUri(source!) != null)
                  OutlinedButton(
                    onPressed: loading ? null : () => verify(open: true),
                    child: const Text('Mở tài liệu gốc'),
                  )
                else
                  const Text('Chưa có liên kết tài liệu gốc trên hệ thống.'),
              ],
              if (issue != null) ...[
                Text(issue!),
                OutlinedButton(
                  onPressed: loading ? null : verify,
                  child: const Text('Kiểm tra lại nguồn'),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
