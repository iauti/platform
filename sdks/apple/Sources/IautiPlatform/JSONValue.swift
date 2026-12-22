import Foundation

/// A JSON value that keeps object keys in document order.
///
/// The spec needs order in one place: localized text falls back to its *first* entry (§10).
/// Foundation's decoders do not keep key order, so the manifest reader uses this small parser.
public enum JSONValue: Sendable, Hashable {
  case null
  case bool(Bool)
  case number(Double)
  case string(String)
  case array([JSONValue])
  case object([(key: String, value: JSONValue)])

  public static func == (lhs: JSONValue, rhs: JSONValue) -> Bool {
    switch (lhs, rhs) {
    case (.null, .null): return true
    case let (.bool(a), .bool(b)): return a == b
    case let (.number(a), .number(b)): return a == b
    case let (.string(a), .string(b)): return a == b
    case let (.array(a), .array(b)): return a == b
    case let (.object(a), .object(b)):
      return a.count == b.count && zip(a, b).allSatisfy { $0.key == $1.key && $0.value == $1.value }
    default: return false
    }
  }

  public func hash(into hasher: inout Hasher) {
    switch self {
    case .null: hasher.combine(0)
    case .bool(let v): hasher.combine(v)
    case .number(let v): hasher.combine(v)
    case .string(let v): hasher.combine(v)
    case .array(let v): hasher.combine(v)
    case .object(let v):
      for (key, value) in v {
        hasher.combine(key)
        hasher.combine(value)
      }
    }
  }

  // MARK: Accessors

  public subscript(key: String) -> JSONValue? {
    guard case .object(let entries) = self else { return nil }
    return entries.first(where: { $0.key == key })?.value
  }

  public var stringValue: String? {
    if case .string(let v) = self { return v }
    return nil
  }

  public var numberValue: Double? {
    if case .number(let v) = self { return v }
    return nil
  }

  public var boolValue: Bool? {
    if case .bool(let v) = self { return v }
    return nil
  }

  public var arrayValue: [JSONValue]? {
    if case .array(let v) = self { return v }
    return nil
  }

  public var objectValue: [(key: String, value: JSONValue)]? {
    if case .object(let v) = self { return v }
    return nil
  }

  public var isObject: Bool { objectValue != nil }

  // MARK: Parsing

  /// Parses UTF-8 JSON. Returns `nil` on any syntax error or trailing garbage.
  public static func parse(_ data: Data) -> JSONValue? {
    var parser = Parser(bytes: [UInt8](data))
    guard let value = parser.parseValue(depth: 0) else { return nil }
    parser.skipWhitespace()
    return parser.index == parser.bytes.count ? value : nil
  }

  public static func parse(_ text: String) -> JSONValue? { parse(Data(text.utf8)) }

  private struct Parser {
    let bytes: [UInt8]
    var index = 0

    mutating func skipWhitespace() {
      while index < bytes.count, [0x20, 0x09, 0x0A, 0x0D].contains(bytes[index]) { index += 1 }
    }

    mutating func parseValue(depth: Int) -> JSONValue? {
      guard depth < 256 else { return nil }
      skipWhitespace()
      guard index < bytes.count else { return nil }
      switch bytes[index] {
      case UInt8(ascii: "{"): return parseObject(depth: depth)
      case UInt8(ascii: "["): return parseArray(depth: depth)
      case UInt8(ascii: "\""): return parseString().map(JSONValue.string)
      case UInt8(ascii: "t"): return literal("true", .bool(true))
      case UInt8(ascii: "f"): return literal("false", .bool(false))
      case UInt8(ascii: "n"): return literal("null", .null)
      default: return parseNumber()
      }
    }

    mutating func literal(_ word: String, _ value: JSONValue) -> JSONValue? {
      let w = Array(word.utf8)
      guard index + w.count <= bytes.count, Array(bytes[index..<index + w.count]) == w else {
        return nil
      }
      index += w.count
      return value
    }

    mutating func parseObject(depth: Int) -> JSONValue? {
      index += 1
      var entries: [(key: String, value: JSONValue)] = []
      skipWhitespace()
      if index < bytes.count, bytes[index] == UInt8(ascii: "}") {
        index += 1
        return .object(entries)
      }
      while true {
        skipWhitespace()
        guard index < bytes.count, bytes[index] == UInt8(ascii: "\""), let key = parseString()
        else { return nil }
        skipWhitespace()
        guard index < bytes.count, bytes[index] == UInt8(ascii: ":") else { return nil }
        index += 1
        guard let value = parseValue(depth: depth + 1) else { return nil }
        // Last duplicate wins, as in JSON.parse.
        if let existing = entries.firstIndex(where: { $0.key == key }) {
          entries[existing].value = value
        } else {
          entries.append((key, value))
        }
        skipWhitespace()
        guard index < bytes.count else { return nil }
        if bytes[index] == UInt8(ascii: ",") {
          index += 1
          continue
        }
        if bytes[index] == UInt8(ascii: "}") {
          index += 1
          return .object(entries)
        }
        return nil
      }
    }

    mutating func parseArray(depth: Int) -> JSONValue? {
      index += 1
      var items: [JSONValue] = []
      skipWhitespace()
      if index < bytes.count, bytes[index] == UInt8(ascii: "]") {
        index += 1
        return .array(items)
      }
      while true {
        guard let value = parseValue(depth: depth + 1) else { return nil }
        items.append(value)
        skipWhitespace()
        guard index < bytes.count else { return nil }
        if bytes[index] == UInt8(ascii: ",") {
          index += 1
          continue
        }
        if bytes[index] == UInt8(ascii: "]") {
          index += 1
          return .array(items)
        }
        return nil
      }
    }

    mutating func hex4() -> UInt32? {
      guard index + 4 <= bytes.count else { return nil }
      var value: UInt32 = 0
      for _ in 0..<4 {
        let c = bytes[index]
        index += 1
        value <<= 4
        switch c {
        case 0x30...0x39: value |= UInt32(c - 0x30)
        case 0x41...0x46: value |= UInt32(c - 0x41 + 10)
        case 0x61...0x66: value |= UInt32(c - 0x61 + 10)
        default: return nil
        }
      }
      return value
    }

    mutating func parseString() -> String? {
      index += 1
      var out: [UInt8] = []
      while index < bytes.count {
        let c = bytes[index]
        index += 1
        switch c {
        case UInt8(ascii: "\""):
          return String(decoding: out, as: UTF8.self)
        case UInt8(ascii: "\\"):
          guard index < bytes.count else { return nil }
          let e = bytes[index]
          index += 1
          switch e {
          case UInt8(ascii: "\""): out.append(0x22)
          case UInt8(ascii: "\\"): out.append(0x5C)
          case UInt8(ascii: "/"): out.append(0x2F)
          case UInt8(ascii: "b"): out.append(0x08)
          case UInt8(ascii: "f"): out.append(0x0C)
          case UInt8(ascii: "n"): out.append(0x0A)
          case UInt8(ascii: "r"): out.append(0x0D)
          case UInt8(ascii: "t"): out.append(0x09)
          case UInt8(ascii: "u"):
            guard var code = hex4() else { return nil }
            if (0xD800...0xDBFF).contains(code), index + 6 <= bytes.count,
              bytes[index] == UInt8(ascii: "\\"), bytes[index + 1] == UInt8(ascii: "u")
            {
              let save = index
              index += 2
              if let low = hex4(), (0xDC00...0xDFFF).contains(low) {
                code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00)
              } else {
                index = save
              }
            }
            let scalar = Unicode.Scalar(code) ?? "\u{FFFD}"
            out.append(contentsOf: Array(String(Character(scalar)).utf8))
          default: return nil
          }
        default:
          if c < 0x20 { return nil }
          out.append(c)
        }
      }
      return nil
    }

    mutating func parseNumber() -> JSONValue? {
      let start = index
      if index < bytes.count, bytes[index] == UInt8(ascii: "-") { index += 1 }
      let digitsStart = index
      while index < bytes.count, (0x30...0x39).contains(bytes[index]) { index += 1 }
      guard index > digitsStart else { return nil }
      if index < bytes.count, bytes[index] == UInt8(ascii: ".") {
        index += 1
        let fraction = index
        while index < bytes.count, (0x30...0x39).contains(bytes[index]) { index += 1 }
        guard index > fraction else { return nil }
      }
      if index < bytes.count, bytes[index] == UInt8(ascii: "e") || bytes[index] == UInt8(ascii: "E") {
        index += 1
        if index < bytes.count, bytes[index] == UInt8(ascii: "+") || bytes[index] == UInt8(ascii: "-") {
          index += 1
        }
        let exponent = index
        while index < bytes.count, (0x30...0x39).contains(bytes[index]) { index += 1 }
        guard index > exponent else { return nil }
      }
      let text = String(decoding: bytes[start..<index], as: UTF8.self)
      return Double(text).map(JSONValue.number)
    }
  }
}

extension JSONValue: Codable {
  public init(from decoder: Decoder) throws {
    if let single = try? decoder.singleValueContainer() {
      if single.decodeNil() {
        self = .null
        return
      }
      if let v = try? single.decode(Bool.self) {
        self = .bool(v)
        return
      }
      if let v = try? single.decode(Double.self) {
        self = .number(v)
        return
      }
      if let v = try? single.decode(String.self) {
        self = .string(v)
        return
      }
      if let v = try? single.decode([JSONValue].self) {
        self = .array(v)
        return
      }
    }
    let keyed = try decoder.container(keyedBy: AnyKey.self)
    self = .object(try keyed.allKeys.map { ($0.stringValue, try keyed.decode(JSONValue.self, forKey: $0)) })
  }

  public func encode(to encoder: Encoder) throws {
    switch self {
    case .null:
      var c = encoder.singleValueContainer()
      try c.encodeNil()
    case .bool(let v):
      var c = encoder.singleValueContainer()
      try c.encode(v)
    case .number(let v):
      var c = encoder.singleValueContainer()
      try c.encode(v)
    case .string(let v):
      var c = encoder.singleValueContainer()
      try c.encode(v)
    case .array(let v):
      var c = encoder.singleValueContainer()
      try c.encode(v)
    case .object(let entries):
      var c = encoder.container(keyedBy: AnyKey.self)
      for (key, value) in entries { try c.encode(value, forKey: AnyKey(key)) }
    }
  }
}

struct AnyKey: CodingKey {
  var stringValue: String
  var intValue: Int? { nil }
  init(_ string: String) { stringValue = string }
  init?(stringValue: String) { self.stringValue = stringValue }
  init?(intValue: Int) { return nil }
}

// Literals, so traits read naturally: `["plan": "pro", "seats": 3, "beta": true]`.
extension JSONValue: ExpressibleByStringLiteral, ExpressibleByIntegerLiteral, ExpressibleByFloatLiteral,
  ExpressibleByBooleanLiteral
{
  public init(stringLiteral value: String) { self = .string(value) }
  public init(integerLiteral value: Int) { self = .number(Double(value)) }
  public init(floatLiteral value: Double) { self = .number(value) }
  public init(booleanLiteral value: Bool) { self = .bool(value) }
}
