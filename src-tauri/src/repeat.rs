use chrono::{Datelike, Duration, NaiveDate, Weekday};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepeatRule {
    pub id: String,
    pub task_id: String,
    pub anchor_day: String,
    pub cycle: String,
    pub every: u32,
    pub weekdays: Vec<u32>,
    pub until_day: Option<String>,
    pub paused: bool,
}

pub fn parse_day(day: &str) -> Result<NaiveDate, String> {
    let date =
        NaiveDate::parse_from_str(day, "%Y-%m-%d").map_err(|_| format!("Data inválida: {day}."))?;
    if date.format("%Y-%m-%d").to_string() != day {
        return Err(format!("Data inválida: {day}."));
    }
    Ok(date)
}

pub fn validate(rule: &RepeatRule) -> Result<(), String> {
    if rule.id.trim().is_empty() || rule.task_id.trim().is_empty() {
        return Err("Regra de repetição sem identificador.".into());
    }
    if !matches!(
        rule.cycle.as_str(),
        "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY"
    ) {
        return Err("Ciclo de repetição inválido.".into());
    }
    if !(1..=365).contains(&rule.every) {
        return Err("O intervalo deve estar entre 1 e 365.".into());
    }
    if rule.cycle == "WEEKLY" {
        if rule.weekdays.is_empty() || rule.weekdays.iter().any(|day| *day > 6) {
            return Err("Escolhe pelo menos um dia da semana.".into());
        }
        let mut unique = rule.weekdays.clone();
        unique.sort_unstable();
        unique.dedup();
        if unique.len() != rule.weekdays.len() {
            return Err("Dias da semana repetidos.".into());
        }
    } else if !rule.weekdays.is_empty() {
        return Err("Dias da semana só se aplicam à repetição semanal.".into());
    }
    if let Some(day) = &rule.until_day {
        parse_day(day)?;
    }
    let anchor = parse_day(&rule.anchor_day)?;
    if rule
        .until_day
        .as_deref()
        .map(parse_day)
        .transpose()?
        .is_some_and(|end| end < anchor)
    {
        return Err("A data final é anterior ao início.".into());
    }
    Ok(())
}

fn month_candidate(anchor: NaiveDate, months: i32) -> Option<NaiveDate> {
    let month_index = anchor.year() * 12 + anchor.month0() as i32 + months;
    let year = month_index.div_euclid(12);
    let month = month_index.rem_euclid(12) as u32 + 1;
    let first_next = if month == 12 {
        NaiveDate::from_ymd_opt(year + 1, 1, 1)?
    } else {
        NaiveDate::from_ymd_opt(year, month + 1, 1)?
    };
    let last = (first_next - Duration::days(1)).day();
    NaiveDate::from_ymd_opt(year, month, anchor.day().min(last))
}

pub fn next_day(
    rule: &RepeatRule,
    anchor_day: &str,
    completed_day: &str,
) -> Result<Option<String>, String> {
    validate(rule)?;
    let anchor = parse_day(anchor_day)?;
    let completed = parse_day(completed_day)?;
    let after = anchor.max(completed);
    let until = rule.until_day.as_deref().map(parse_day).transpose()?;
    let candidate = match rule.cycle.as_str() {
        "DAILY" => {
            let elapsed = (after - anchor).num_days();
            let steps = elapsed / rule.every as i64 + 1;
            anchor.checked_add_signed(Duration::days(steps * rule.every as i64))
        }
        "WEEKLY" => {
            let anchor_monday =
                anchor - Duration::days(anchor.weekday().num_days_from_monday() as i64);
            let mut cursor = after + Duration::days(1);
            let mut found = None;
            for _ in 0..(rule.every as usize * 7 + 7) {
                let weeks = (cursor - anchor_monday).num_days() / 7;
                let weekday = match cursor.weekday() {
                    Weekday::Sun => 0,
                    value => value.num_days_from_monday() + 1,
                };
                if weeks % rule.every as i64 == 0 && rule.weekdays.contains(&weekday) {
                    found = Some(cursor);
                    break;
                }
                cursor += Duration::days(1);
            }
            found
        }
        "MONTHLY" => {
            let elapsed_months = (after.year() - anchor.year()) * 12 + after.month0() as i32
                - anchor.month0() as i32;
            let mut step = (elapsed_months.max(0) as u32 / rule.every) * rule.every;
            let mut found = None;
            for _ in 0..2 {
                if let Some(day) = month_candidate(anchor, step as i32) {
                    if day > after {
                        found = Some(day);
                        break;
                    }
                }
                step += rule.every;
            }
            found
        }
        "YEARLY" => {
            let elapsed_years = (after.year() - anchor.year()).max(0) as u32;
            let mut step = (elapsed_years / rule.every) * rule.every;
            let mut found = None;
            for _ in 0..2 {
                if let Some(day) = month_candidate(anchor, (step * 12) as i32) {
                    if day > after {
                        found = Some(day);
                        break;
                    }
                }
                step += rule.every;
            }
            found
        }
        _ => unreachable!(),
    };
    Ok(candidate
        .filter(|day| until.is_none_or(|end| *day <= end))
        .map(|day| day.format("%Y-%m-%d").to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rule(cycle: &str, every: u32, weekdays: Vec<u32>) -> RepeatRule {
        RepeatRule {
            id: "rule".into(),
            task_id: "task".into(),
            anchor_day: "2026-12-18".into(),
            cycle: cycle.into(),
            every,
            weekdays,
            until_day: None,
            paused: false,
        }
    }

    #[test]
    fn next_daily_and_weekly_skip_missed_days() {
        assert_eq!(
            next_day(&rule("DAILY", 2, vec![]), "2026-12-10", "2026-12-18")
                .unwrap()
                .as_deref(),
            Some("2026-12-20")
        );
        assert_eq!(
            next_day(&rule("WEEKLY", 2, vec![1, 5]), "2026-12-14", "2026-12-18")
                .unwrap()
                .as_deref(),
            Some("2026-12-28")
        );
    }

    #[test]
    fn month_end_and_leap_day_are_clamped_without_drifting() {
        assert_eq!(
            next_day(&rule("MONTHLY", 1, vec![]), "2026-01-31", "2026-01-31")
                .unwrap()
                .as_deref(),
            Some("2026-02-28")
        );
        assert_eq!(
            next_day(&rule("MONTHLY", 1, vec![]), "2026-01-31", "2026-02-28")
                .unwrap()
                .as_deref(),
            Some("2026-03-31")
        );
        assert_eq!(
            next_day(&rule("YEARLY", 1, vec![]), "2024-02-29", "2024-02-29")
                .unwrap()
                .as_deref(),
            Some("2025-02-28")
        );
    }

    #[test]
    fn inclusive_end_stops_future_instances() {
        let mut cfg = rule("DAILY", 1, vec![]);
        cfg.until_day = Some("2026-12-19".into());
        assert_eq!(
            next_day(&cfg, "2026-12-18", "2026-12-18")
                .unwrap()
                .as_deref(),
            Some("2026-12-19")
        );
        assert_eq!(next_day(&cfg, "2026-12-19", "2026-12-19").unwrap(), None);
    }
}
