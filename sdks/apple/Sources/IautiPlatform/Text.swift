import Foundation

/// A run of text in a formatted message (spec §10.1). `.text` may contain "\n" (a line break).
public indirect enum TextInline: Sendable, Hashable {
  case text(String)
  case bold([TextInline])
  case italic([TextInline])
  /// Only `https:`, `http:` and `mailto:` addresses become links.
  case link(String, [TextInline])
}

/// A block of a formatted message (spec §10.1).
public enum TextBlock: Sendable, Hashable {
  case paragraph([TextInline])
  case bullets([[TextInline]])
  case numbered([[TextInline]], start: Int)
}

/// Markdown limited to spec §10.1 → blocks an app renders with its own text views. Never fails:
/// anything it does not know stays as text. Same rules and conformance cases as every other SDK.
public func parseText(_ source: String) -> [TextBlock] {
  var blocks: [TextBlock] = []
  var para: [String] = []
  var list: (numbered: Bool, start: Int, items: [String])?

  func flushPara() {
    if !para.isEmpty { blocks.append(.paragraph(parseInline(para.joined(separator: "\n")))) }
    para = []
  }
  func flushList() {
    guard let l = list else { return }
    let items = l.items.map(parseInline)
    // A blank line between items does not split the list.
    switch (blocks.last, l.numbered) {
    case (.bullets(let prev)?, false): blocks[blocks.count - 1] = .bullets(prev + items)
    case (.numbered(let prev, let start)?, true): blocks[blocks.count - 1] = .numbered(prev + items, start: start)
    default: blocks.append(l.numbered ? .numbered(items, start: l.start) : .bullets(items))
    }
    list = nil
  }

  let normalized = source.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
  for raw in normalized.split(separator: "\n", omittingEmptySubsequences: false) {
    let line = String(raw).trimmingTrailingWhitespace()
    if line.allSatisfy(\.isWhitespace) {
      flushPara()
      flushList()
      continue
    }
    if let item = listItem(line) {
      flushPara()
      if let l = list, l.numbered != item.numbered { flushList() }
      if list == nil { list = (item.numbered, item.start, []) }
      list!.items.append(item.text)
    } else if list != nil, line.first?.isWhitespace == true {
      // An indented line continues the item above it.
      list!.items[list!.items.count - 1] += "\n" + line.trimmingCharacters(in: .whitespaces)
    } else {
      flushList()
      para.append(line.trimmingCharacters(in: .whitespaces))
    }
  }
  flushPara()
  flushList()
  return blocks
}

/// The plain reading of a formatted message: for a native alert or an accessibility label.
public func textToPlain(_ blocks: [TextBlock]) -> String {
  func inline(_ nodes: [TextInline]) -> String {
    nodes.map {
      switch $0 {
      case .text(let s): s
      case .bold(let c), .italic(let c), .link(_, let c): inline(c)
      }
    }.joined()
  }
  return blocks.map { block in
    switch block {
    case .paragraph(let p): inline(p)
    case .bullets(let items): items.map { "• " + inline($0) }.joined(separator: "\n")
    case .numbered(let items, let start):
      items.enumerated().map { "\(start + $0.offset). " + inline($0.element) }.joined(separator: "\n")
    }
  }.joined(separator: "\n\n")
}

// MARK: - Parsing

private func listItem(_ line: String) -> (numbered: Bool, start: Int, text: String)? {
  let chars = Array(line)
  var i = 0
  while i < chars.count, chars[i].isWhitespace { i += 1 }
  guard i < chars.count else { return nil }
  if "-*+".contains(chars[i]), i + 1 < chars.count, chars[i + 1].isWhitespace {
    return (false, 1, String(chars[(i + 1)...]).trimmingCharacters(in: .whitespaces))
  }
  var j = i
  while j < chars.count, j - i < 9, chars[j].isASCII, chars[j].isNumber { j += 1 }
  guard j > i, j < chars.count, chars[j] == "." || chars[j] == ")", j + 1 < chars.count, chars[j + 1].isWhitespace,
    let start = Int(String(chars[i..<j]))
  else { return nil }
  return (true, start, String(chars[(j + 1)...]).trimmingCharacters(in: .whitespaces))
}

private let punctuation = Set("!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~")

private func isSafeURL(_ url: String) -> Bool {
  let lower = url.lowercased()
  return lower.hasPrefix("https://") || lower.hasPrefix("http://") || lower.hasPrefix("mailto:")
}

func parseInline(_ string: String) -> [TextInline] { parseInline(Array(string)) }

private func parseInline(_ s: [Character]) -> [TextInline] {
  var out: [TextInline] = []
  var text = ""
  func push(_ node: TextInline) {
    if !text.isEmpty { out.append(.text(text)) }
    text = ""
    out.append(node)
  }
  var i = 0
  while i < s.count {
    let ch = s[i]
    if ch == "\\", i + 1 < s.count, punctuation.contains(s[i + 1]) {
      text.append(s[i + 1])
      i += 2
      continue
    }
    if ch == "<", let auto = readAutolink(s, i) {
      push(.link(auto.url, [.text(auto.url)]))
      i = auto.end
      continue
    }
    if ch == "[", let link = readLink(s, i) {
      let label = parseInline(Array(link.label))
      if isSafeURL(link.url) {
        push(.link(link.url, label))
      } else {
        for node in label {
          if case .text(let t) = node { text += t } else { push(node) }
        }
      }
      i = link.end
      continue
    }
    if ch == "*" || ch == "_" {
      // "***both***": bold and italic at once.
      let triple = [ch, ch, ch]
      if starts(s, triple, at: i), canOpen(s, i, triple) {
        let close = findClose(s, i + 3, triple)
        if close > 0 {
          push(.bold([.italic(parseInline(Array(s[(i + 3)..<close])))]))
          i = close + 3
          continue
        }
      }
      let double = i + 1 < s.count && s[i + 1] == ch
      let delim = double ? [ch, ch] : [ch]
      let close = canOpen(s, i, delim) ? findClose(s, i + delim.count, delim) : -1
      if close > 0 {
        let inner = parseInline(Array(s[(i + delim.count)..<close]))
        push(double ? .bold(inner) : .italic(inner))
        i = close + delim.count
        continue
      }
      // Not emphasis: keep the whole run as text so "**" is not read as two "*".
      text.append(contentsOf: delim)
      i += delim.count
      continue
    }
    text.append(ch)
    i += 1
  }
  if !text.isEmpty { out.append(.text(text)) }
  return out
}

private func at(_ s: [Character], _ i: Int) -> Character? { i >= 0 && i < s.count ? s[i] : nil }
private func isSpace(_ c: Character?) -> Bool { c == nil || c!.isWhitespace }
private func isWord(_ c: Character?) -> Bool { c.map { $0.isLetter || $0.isNumber } ?? false }
private func starts(_ s: [Character], _ delim: [Character], at i: Int) -> Bool {
  i + delim.count <= s.count && Array(s[i..<(i + delim.count)]) == delim
}

private func canOpen(_ s: [Character], _ i: Int, _ delim: [Character]) -> Bool {
  let after = at(s, i + delim.count)
  if isSpace(after) || after == delim[0] { return false }
  // "_" inside a word (snake_case) is not emphasis.
  return !(delim[0] == "_" && isWord(at(s, i - 1)))
}

private func canClose(_ s: [Character], _ i: Int, _ delim: [Character]) -> Bool {
  if isSpace(at(s, i - 1)) { return false }
  if at(s, i + delim.count) == delim[0] || at(s, i - 1) == delim[0] { return false }
  return !(delim[0] == "_" && isWord(at(s, i + delim.count)))
}

/// The next unescaped `delim` that can close, skipping links. -1 when none.
private func findClose(_ s: [Character], _ from: Int, _ delim: [Character]) -> Int {
  var j = from
  while j < s.count {
    let c = s[j]
    if c == "\\" {
      j += 2
      continue
    }
    if c == "[", let link = readLink(s, j) {
      j = link.end
      continue
    }
    if starts(s, delim, at: j), j > from, canClose(s, j, delim) { return j }
    // Skip over a run of the other width so "**" never closes "*" and the reverse.
    if c == delim[0] { while at(s, j + 1) == c { j += 1 } }
    j += 1
  }
  return -1
}

private func readLink(_ s: [Character], _ start: Int) -> (label: String, url: String, end: Int)? {
  var j = start + 1
  while j < s.count, s[j] != "]" {
    if s[j] == "\\" { j += 1 } else if s[j] == "[" { return nil }
    j += 1
  }
  guard at(s, j) == "]", at(s, j + 1) == "(" else { return nil }
  // Balanced parentheses may appear in the address: [x](https://w.org/A_(b)).
  var depth = 0
  var close = -1
  var k = j + 2
  while k < s.count {
    if s[k] == "(" {
      depth += 1
    } else if s[k] == ")" {
      if depth == 0 {
        close = k
        break
      }
      depth -= 1
    }
    k += 1
  }
  guard close >= 0 else { return nil }
  let url = String(s[(j + 2)..<close]).trimmingCharacters(in: .whitespaces)
  guard !url.isEmpty, !url.contains(where: \.isWhitespace) else { return nil }
  return (String(s[(start + 1)..<j]), url, close + 1)
}

private func readAutolink(_ s: [Character], _ start: Int) -> (url: String, end: Int)? {
  var j = start + 1
  while j < s.count, s[j] != ">" {
    if s[j].isWhitespace || s[j] == "<" { return nil }
    j += 1
  }
  guard j < s.count else { return nil }
  let url = String(s[(start + 1)..<j])
  let prefix = ["https://", "http://", "mailto:"].first { url.lowercased().hasPrefix($0) }
  guard let prefix, url.count > prefix.count else { return nil }
  return (url, j + 1)
}

extension String {
  fileprivate func trimmingTrailingWhitespace() -> String {
    var s = self
    while let last = s.last, last.isWhitespace { s.removeLast() }
    return s
  }
}
