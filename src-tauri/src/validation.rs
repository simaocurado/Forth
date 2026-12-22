pub(crate) fn valid_title(title: &str) -> Result<String, String> {
    let title = title.trim();
    if title.is_empty() {
        Err("A tarefa precisa de um título.".to_owned())
    } else {
        Ok(title.to_owned())
    }
}

pub(crate) fn valid_day(day: &str) -> Result<(), String> {
    let bytes = day.as_bytes();
    if bytes.len() != 10
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || !bytes
            .iter()
            .enumerate()
            .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
    {
        return Err("A data deve ter o formato YYYY-MM-DD.".to_owned());
    }
    let year: u32 = day[0..4]
        .parse()
        .map_err(|error: std::num::ParseIntError| error.to_string())?;
    let month: usize = day[5..7]
        .parse()
        .map_err(|error: std::num::ParseIntError| error.to_string())?;
    let day_number: u32 = day[8..10]
        .parse()
        .map_err(|error: std::num::ParseIntError| error.to_string())?;
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let month_lengths = [
        31,
        if leap { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];
    if !(1..=12).contains(&month) || day_number == 0 || day_number > month_lengths[month - 1] {
        return Err("Data de calendário inválida.".to_owned());
    }
    Ok(())
}

pub(crate) fn valid_hh_mm(value: &str) -> Result<(), String> {
    let bytes = value.as_bytes();
    let valid = bytes.len() == 5
        && bytes[0].is_ascii_digit()
        && bytes[1].is_ascii_digit()
        && bytes[2] == b':'
        && bytes[3].is_ascii_digit()
        && bytes[4].is_ascii_digit();
    if !valid {
        return Err(format!("Hora inválida: {value}."));
    }
    let hours: u32 = value[0..2]
        .parse()
        .map_err(|_| "Hora inválida.".to_owned())?;
    let minutes: u32 = value[3..5]
        .parse()
        .map_err(|_| "Hora inválida.".to_owned())?;
    if hours > 23 || minutes > 59 {
        return Err(format!("Hora inválida: {value}."));
    }
    Ok(())
}

pub(crate) fn valid_hex_color(value: &str) -> bool {
    value.len() == 7
        && value.starts_with('#')
        && value.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)
}
