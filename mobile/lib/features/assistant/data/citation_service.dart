import '../../../core/network/app_services.dart';
import 'assistant_cubit.dart';

class StaleCitation implements Exception {}

/// Revalidate evidence against public APIs before presenting it as current.
Future<Map<String, dynamic>> verifyCitation(
  PublicApi api,
  ChatCitation citation,
  String? age,
) async {
  final response = await api.get(
    '/sources/${Uri.encodeComponent(citation.sourceId)}',
  );
  final source = Map<String, dynamic>.from(
    (response.data as Map)['data'] as Map,
  );
  final c = citation.json;
  if (source['id'] != citation.sourceId ||
      source['revision'] != citation.revision ||
      source['is_active'] != true) {
    throw StaleCitation();
  }
  final start = c['page_start'], end = c['page_end'];
  if (source['media_type'] == 'PDF') {
    if (start is! int ||
        end is! int ||
        source['page_count'] is! int ||
        start < 1 ||
        end < start ||
        end > (source['page_count'] as int)) {
      throw StaleCitation();
    }
  } else if (source['media_type'] != 'WEB' || start != null || end != null) {
    throw StaleCitation();
  }
  if (c['article_id'] != null) {
    final result = await api.get(
      '/articles/${Uri.encodeComponent(c['article_id'] as String)}',
    );
    final article = (result.data as Map)['data'] as Map;
    if (article['id'] != c['article_id'] ||
        article['content_revision'] != c['article_revision'] ||
        article['status'] != 'PUBLISHED' ||
        article['content_checked'] != true ||
        (article['age_group'] != 'ALL' && article['age_group'] != age)) {
      throw StaleCitation();
    }
    final references = article['references'] as List;
    if (!references.any(
      (ref) =>
          ref['source_id'] == citation.sourceId &&
          (start == null
              ? ref['page_start'] == null && ref['page_end'] == null
              : ref['page_start'] is int &&
                    ref['page_end'] is int &&
                    ref['page_start'] <= start &&
                    ref['page_end'] >= end),
    )) {
      throw StaleCitation();
    }
  } else if (c['article_revision'] != null) {
    throw StaleCitation();
  }
  return source;
}

Uri? sourceUri(Map<String, dynamic> source) {
  final uri = Uri.tryParse(source['original_url'] as String? ?? '');
  return uri != null &&
          {'http', 'https'}.contains(uri.scheme) &&
          uri.host.isNotEmpty &&
          uri.userInfo.isEmpty
      ? uri
      : null;
}
