final class VaultItem {
  const VaultItem({required this.id, required this.type, required this.title, required this.tags, required this.favorite, required this.createdAt, required this.updatedAt, required this.revision, this.username, this.password, this.urls = const [], this.notes, this.content, this.noteFormat});
  final String id, type, title;
  final String? username, password, notes, content, noteFormat;
  final List<String> urls, tags;
  final bool favorite;
  final int createdAt, updatedAt, revision;
  bool matches(String query) => '$title ${username ?? ''} ${urls.join(' ')} ${tags.join(' ')} ${content ?? ''}'.toLowerCase().contains(query.toLowerCase());
}

final class Tombstone {
  const Tombstone({required this.itemId, required this.revision, required this.deletedAt});
  final String itemId;
  final int revision, deletedAt;
}
