// Scan UTF-8 in one pass. Return byte offsets into the original input, never HTML.
// Zero means a document-wide construct invalidated ALL earlier boundaries.
use std::cell::RefCell;

thread_local! {
    static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn reserve(len: usize) -> *mut u8 {
    INPUT.with_borrow_mut(|buf| {
        buf.resize(len, 0);
        buf.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn next_break(from: usize) -> usize {
    INPUT.with_borrow(|buf| scan(buf, from))
}

fn scan(buf: &[u8], from: usize) -> usize {
    let mut offset = from;
    let mut blank = false;
    let mut fence = None;
    for row in buf[from..].split_inclusive(|&c| c == b'\n') {
        let line = row.trim_ascii_end();
        if let Some((marker, size)) = fence {
            if line.len() >= size && line.iter().all(|&c| c == marker) {
                fence = None;
            } else if line.trim_ascii_start().starts_with(&[marker; 3]) {
                // Ambiguous closing fence (indentation, trailing characters).
                return 0;
            }
        } else {
            // A flush-left paragraph or heading after a blank line cannot
            // continue a list, block quote, table or indented code block.
            if blank
                && offset - from >= 8192
                && line
                    .first()
                    .is_some_and(|c| c.is_ascii_alphabetic() || !c.is_ascii() || *c == b'#')
            {
                return offset;
            }
            if line.starts_with(b"```") || line.starts_with(b"~~~") {
                let marker = line[0];
                let size = line.iter().take_while(|&&c| c == marker).count();
                if marker == b'`' && line[size..].contains(&marker) {
                    return 0;
                }
                fence = Some((marker, size));
            } else if line.contains(&b'<')
                || line.windows(2).any(|s| matches!(s, b"]:" | b"[^" | b"$$"))
                || line.windows(3).any(|s| matches!(s, b"```" | b"~~~"))
            {
                // Raw HTML, references, math and nested fences can span sections.
                return 0;
            }
        }
        blank = line.is_empty();
        offset += row.len();
    }
    buf.len()
}
