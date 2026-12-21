Feature: One copy, with a checklist of what it takes
  The footer's ⋯ menu used to offer five copies: Copy, Copy ids, With stack, Copy list (the selection by
  space) and Copy list (everything shown by space), and the item menu had Copy ready for review. Now there
  is one checklist of what a copy takes and one Copy button. Every copy the old items made is a set of ticks.
  The ticks are kept per container, as the View settings are.

  Background:
    Given the project has "!1" "Fix the login", "!2" "Add the store" and "!3" "Stacked on two"
    And "!3" is built on "!2"
    And "!1" is in the space "Auth" and "!2" and "!3" are in the space "Store"
    And "!2" is ready for review, with "@ana" as its suggested reviewer
    And "!3" has a canceled pipeline
    And Issues & PRs is open in a kehikko whose footer the host draws

  @UC-010
  Scenario: UC-010 The ⋯ menu holds the checklist and one Copy
    Given I have selected "!1"
    Then the footer offers the ticks "Only the selected", "Only ready for review", "By space", "Titles and links", "Stack tree" and "Suggested reviewer"
    And the ticks are under the headings "Include", "Group" and "Each line"
    And the footer has one copy button, "Copy"
    And no footer item is called "Copy ids", "Copy list" or "With stack"

  @UC-011
  Scenario: UC-011 Copy, as it was: the selected references with links and titles
    Given I have selected "!1" and "!2"
    When I press Copy in the footer
    Then the clipboard holds
      """
      [!1](https://gitlab.com/g/p/-/merge_requests/1) Fix the login
      [!2](https://gitlab.com/g/p/-/merge_requests/2) Add the store
      """
    And the footer says "Copied 2"

  @UC-012
  Scenario: UC-012 Copy ids, as it was: untick "Titles and links"
    Given I have selected "!1" and "!2"
    When I untick "Titles and links" in the footer
    And I press Copy in the footer
    Then the clipboard holds "!1 !2"

  @UC-013
  Scenario: UC-013 Copy with stack, as it was: tick "Stack tree"
    Given I have selected "!3"
    When I tick "Stack tree" in the footer
    And I press Copy in the footer
    Then the clipboard holds
      """
      Stack of 2:
      [!2](https://gitlab.com/g/p/-/merge_requests/2) Add the store
      └─ [!3](https://gitlab.com/g/p/-/merge_requests/3) Stacked on two
      """

  @UC-014
  Scenario: UC-014 Copy ids with stack, as it was: untick "Titles and links", tick "Stack tree"
    Given I have selected "!3"
    When I untick "Titles and links" in the footer
    And I tick "Stack tree" in the footer
    And I press Copy in the footer
    Then the clipboard holds
      """
      !3

      Stack, bottom first: !2 → !3
      """

  @UC-015
  Scenario: UC-015 Copy list, as it was: the selection by space
    Given I have selected "!1" and "!2"
    When I tick "By space" in the footer
    And I press Copy in the footer
    Then the clipboard holds
      """
      ### Auth

      - [!1](https://gitlab.com/g/p/-/merge_requests/1) Fix the login

      ### Store

      - [!2](https://gitlab.com/g/p/-/merge_requests/2) Add the store
      """

  @UC-016
  Scenario: UC-016 Copy list of everything shown, as it was: untick "Only the selected", tick "By space"
    Given I have selected "!1"
    When I untick "Only the selected" in the footer
    And I tick "By space" in the footer
    And I press Copy in the footer
    Then the clipboard holds
      """
      ### Auth

      - [!1](https://gitlab.com/g/p/-/merge_requests/1) Fix the login

      ### Store

      - [!2](https://gitlab.com/g/p/-/merge_requests/2) Add the store
      - [!3](https://gitlab.com/g/p/-/merge_requests/3) Stacked on two
      """

  @UC-017
  Scenario: UC-017 Copy ready for review, as it was: ready only, by space, with reviewers
    When I tick "Only ready for review" in the footer
    And I tick "By space" in the footer
    And I tick "Suggested reviewer" in the footer
    And I press Copy in the footer
    Then the clipboard holds
      """
      ### Store

      - [!2](https://gitlab.com/g/p/-/merge_requests/2) Add the store (suggested: @ana)
      """

  @UC-018
  Scenario: UC-018 With nothing selected there is no "Only the selected", and Copy takes what is shown
    Then the footer offers the ticks "Only ready for review", "By space", "Titles and links", "Stack tree" and "Suggested reviewer"
    When I press Copy in the footer
    Then the clipboard holds
      """
      [!1](https://gitlab.com/g/p/-/merge_requests/1) Fix the login
      [!2](https://gitlab.com/g/p/-/merge_requests/2) Add the store
      [!3](https://gitlab.com/g/p/-/merge_requests/3) Stacked on two
      """

  @UC-019
  Scenario: UC-019 The ticks are kept for the container
    When I tick "By space" in the footer
    And I untick "Titles and links" in the footer
    Then the container keeps the ticks
    When Issues & PRs is opened again in that container
    Then "By space" is ticked in the footer
    And "Titles and links" is not ticked in the footer

  @UC-020
  Scenario: UC-020 Where the page draws its own bar, the same checklist is one keyboard menu
    Given the host does not draw the footer
    And I have selected "!1" and "!2"
    When I open the Copy menu with the keyboard
    Then the menu offers the ticks "Only the selected", "Only ready for review", "By space", "Titles and links", "Stack tree" and "Suggested reviewer"
    When I tick "By space" in the menu with the keyboard
    And I choose Copy in the menu with the keyboard
    Then the clipboard holds
      """
      ### Auth

      - [!1](https://gitlab.com/g/p/-/merge_requests/1) Fix the login

      ### Store

      - [!2](https://gitlab.com/g/p/-/merge_requests/2) Add the store
      """

  @UC-021
  Scenario Outline: UC-021 The checklist and Copy are in the footer's ⋯ at <width> pixels
    Given I have selected "!1"
    When the footer is <width> pixels wide
    Then every tick and Copy is in the footer's ⋯ menu, the ticks before Copy
    And the footer has at most 16 items

    Examples:
      | width |
      | 900   |
      | 380   |
      | 280   |
      | 200   |

  @UC-022
  Scenario: UC-022 A host before the ⋯ mark puts the checklist and Copy in its row at 380 pixels
    Given I have selected "!1"
    When a host before protocol 2.207.0 lays the footer out at 380 pixels
    Then every tick and Copy is in the footer's row

  @UC-023
  Scenario: UC-023 An agent's list for review is the same copy
    When an agent asks for the list for review
    Then the agent's list is what Copy makes with "Only ready for review", "By space", "Titles and links" and "Suggested reviewer" ticked

  @UC-034
  Scenario: UC-034 Select ready changes and see why the rest wait
    When I press Review lists in the footer
    And I press "Ready for review" in the review dialog
    Then the review dialog shows "Held back"
    And the review dialog shows "!1 · draft"
    And the review dialog shows "!3 · its pipeline was canceled"
    When I press "Replace selection with matches" in the review dialog
    Then the review selection is "!2"

  @UC-035
  Scenario: UC-035 Select a reviewer's outstanding changes by part of a name
    When I press Review lists in the footer
    And I enter "Simon" as the reviewer
    And I press "Needs a re-review" in the review dialog
    Then the review dialog shows "not reviewed yet"
    When I press "Replace selection with matches" in the review dialog
    Then the review selection is "!2"

  @UC-036
  Scenario: UC-036 An earlier comment in partial history cannot establish a re-review
    Given the agent reads only an earlier comment on "!2" from partial reviewer history
    When an agent asks for the list for review
    Then the agent reports incomplete history for "!2" and no re-reviews
