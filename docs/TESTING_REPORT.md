# QuadraMinds 5.0 — Testing Report

**Execution Command:** `.venv\Scripts\python.exe -m pytest tests -v --tb=short`  
**Date:** 2026-12-31  
**Result:** **57 passed, 0 failed, 0 skipped** (`58.41s`)

## Coverage Across Required Workflows

| # | Workflow | Test(s) | Result |
|---|---|---|---|
| 1 | Registration & login | `test_register_needs_consent_and_hashes_password`, `test_duplicate_login_logout_and_protection`, `test_login_is_rate_limited`, `test_session_expiry` | PASSED |
| 2–3 | Forgot password, reset & verification | `test_forgot_password_reset_and_email_verification`, `test_smtp_never_fakes_success_when_unconfigured` | PASSED |
| 4 | Chat conversation | `test_companion_overthinking_retrieval_and_attribution`, `test_companion_adapts_to_different_inputs`, `test_companion_crisis_banner`, `test_regenerate_replaces_last_reply` | PASSED |
| 5 | Psychology knowledge retrieval | `test_knowledge_base_covers_all_20_topics_and_retrieves` | PASSED |
| 6 | Source attribution & verification | `test_companion_overthinking_retrieval_and_attribution`, `test_admin_knowledge_crud_import_and_source_verification` | PASSED |
| 7 | Conversation persistence | `test_chats_not_stored_when_saving_is_off`, `test_companion_rename_search_modes_clear`, `test_message_pages_and_patterns` | PASSED |
| 8 | Assessment | `test_questions_follow_answers_and_stop_adaptively`, `test_skip_finish_rules`, `test_elevated_risk_shows_banner`, `test_screening_suggestions_are_validated_and_verbatim`, `test_assessment_entry_values_are_validated`, `test_structural_question_checks` | PASSED |
| 9 | Report generation & comparison | `test_full_report_is_verified_and_grounded`, `test_phq9_item9_forces_crisis_and_floor`, `test_report_not_stored_when_saving_off`, `test_quote_verification_unit`, `test_report_has_all_required_parts`, `test_consistency_notes_flag_mismatch_without_changing_scores`, `test_report_download_and_escaping`, `test_compare_reports_orders_by_date_and_scores` | PASSED |
| 10 | Mood tracking | `test_mood_journal_progress`, `test_mood_intensity_future_days_and_insights` | PASSED |
| 11 | Journal | `test_mood_journal_progress`, `test_journal_search_filter_tags_privacy_and_prompts`, `test_journal_analysis_excludes_private_and_checks_quotes`, `test_journal_ai_needs_enough_entries` | PASSED |
| 12 | Analytics graphs | `test_dashboard_and_analytics_use_real_records`, `test_routes_theme_responsive_and_charts_present` | PASSED |
| 13 | Admin knowledge management | `test_admin_knowledge_crud_import_and_source_verification`, `test_first_user_is_admin_and_diagnostics_are_private`, `test_backup_is_a_readable_copy` | PASSED |
| 14 | Responsive navigation | `test_index_and_static_assets_serve_200`, `test_all_es_module_imports_resolve`, `test_routes_theme_responsive_and_charts_present` | PASSED |
| 15 | Theme persistence & no local AI | `test_routes_theme_responsive_and_charts_present`, `test_no_local_ai_remnants_in_active_code` | PASSED |
| + | Security, privacy & voice | `test_state_changing_calls_need_header`, `test_cross_origin_post_is_blocked`, `test_search_text_cannot_inject_sql`, `test_new_endpoints_are_user_scoped`, `test_prompt_injection_is_sanitized`, `test_users_cannot_see_each_other`, `test_account_privacy_export_delete`, `test_voice_endpoints`, `test_hosted_adapter_fallback_when_endpoint_fails`, `test_status_and_health` | PASSED |

## Scope & Honest Limitations
- `test_voice_endpoints` monkeypatches `transcribe()` rather than decoding a real microphone audio file through `faster-whisper`.
- `test_hosted_adapter_fallback_when_endpoint_fails` tests fallback behavior without calling a paid external LLM.
- Frontend tests validate HTTP serving, ES module import resolution, route registration, Chart.js integration, responsive CSS rules, theme persistence hooks, and absence of local-AI remnants; interactive browser click-through (e.g. Playwright) was not run in this suite.
