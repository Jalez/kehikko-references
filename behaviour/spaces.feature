Feature: Issues and changes by space
  A person orders and groups the list by the space each reference is in, at any depth of the project's
  tree of spaces, and sees which space it is at every width.

  Background:
    Given the project's spaces are "Store", "Store › Checkout", "Store › Checkout › Payments" and "Cache"
    And "Store" names "#7"
    And "Store › Checkout › Payments" names "#12"
    And "Cache" names "!40"
    And "#99" is in no space
    And Issues & PRs is open in a kehikko

  @UC-024
  Scenario: UC-024 The Space column shows the whole path, at any depth
    When the list is 1200 px wide
    Then the row "#12" says its space is "… › Payments"
    And the row "#12" tells "In Store › Checkout › Payments" on hover
    And the row "#7" says its space is "Store"

  @UC-025
  Scenario: UC-025 Sort by Space puts the list in the tree's order, with no space last
    When I choose "Space" under Sort by
    Then the rows are "#7", "#12", "!40", "#99" in that order

  @UC-026
  Scenario: UC-026 Group by space draws a heading per space, with no space last
    When the list is 1200 px wide
    And I turn on "Group by space"
    Then the headings are "Store", "Store › Checkout › Payments", "Cache", "Not in any space" in that order
    And under the heading "Cache" is "!40"
    And under the heading "Not in any space" is "#99"

  @UC-027
  Scenario Outline: UC-027 Where the Space column drops, the headings still say the space
    When the list is <width> px wide
    And I turn on "Group by space"
    Then no row has a Space column
    And the heading "Store › Checkout › Payments" reads "<shown>"

    Examples:
      | width | shown                       |
      | 380   | Store › Checkout › Payments |
      | 280   | Store › Checkout › Payments |
      | 200   | Store › … › Payments        |

  @UC-028
  Scenario: UC-028 The choice is kept for the container
    When I choose "Space" under Sort by
    And I turn on "Group by space"
    And the container is opened again with what it kept
    Then Sort by is on "Space"
    And "Group by space" is on
    And the headings are "Store", "Store › Checkout › Payments", "Cache", "Not in any space" in that order

  @UC-029
  Scenario: UC-029 The copy by space has the same headings as the list
    When I tick "By space" in the Copy menu and copy
    Then the copy has the headings "Store", "Store › Checkout › Payments", "Cache", "Not in any space" in that order
