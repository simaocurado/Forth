use std::path::PathBuf;

pub(crate) fn test_path() -> PathBuf {
    std::env::temp_dir()
        .join(format!("todo-rust-test-{}", uuid::Uuid::now_v7()))
        .join("tasks.sqlite3")
}

pub(crate) fn cleanup(path: &PathBuf) {
    std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
}
