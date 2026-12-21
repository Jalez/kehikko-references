Feature: Review merged changes by local date

  @UC-030
  Scenario: UC-030 Verified empty history shows zero
    Given complete history with no merges
    When I open Recap
    Then today's count is "0" and the detail says "No merges."
    And the comparison says "0 this period"

  @UC-031
  Scenario: UC-031 Incomplete history leaves empty days unknown
    Given incomplete history with no merges
    When I open Recap
    Then today's count is "—" and the detail says "No merges recorded. History is incomplete."
    And Recap warns about incomplete history instead of comparing periods

  @UC-032
  Scenario: UC-032 Known merges in incomplete history are a lower bound
    Given incomplete history with one merge today
    When I open Recap
    Then today's count is "1+" and the detail says "First change"
    And Recap warns about incomplete history instead of comparing periods

  @UC-033
  Scenario: UC-033 Local midnight separates yesterday's merges from today's
    Given complete history with merges just before and at local midnight
    When I open Recap
    Then today's count is "1" and the detail says "First change"
    When I choose yesterday
    Then only "Earlier change" appears for yesterday
