Feature: An agent selects the references it names
  An agent that has worked out which references a person wants (the changes ready for review, say)
  makes them the selection in Issues & PRs, replacing what was selected. It is the one selection a
  person makes: they see the rows ticked, and copy, move, change or clear them with the usual controls.

  Background:
    Given the project has "!4916", "!5723", "!5800", "gh#41" and "gh#42"
    And Issues & PRs is open in a kehikko
    And I have selected "gh#41"

  @UC-001
  Scenario: UC-001 The agent's references replace what was selected
    When an agent selects "!4916" and "!5723"
    Then the selection is "!4916" and "!5723"
    And the rows "!4916" and "!5723" are ticked
    And the agent is told "Asked the Issues & PRs list open on this project to select !4916, !5723, replacing what was selected."

  @UC-002
  Scenario: UC-002 The agent is told which it could not select, and why
    When an agent selects "!4916", "!9999" and "gh#7"
    Then the selection is "!4916"
    And the agent is told "Not selected: !9999: its tracker has no such issue or change; gh#7: it is not in this project’s issues and changes, as this list writes them."

  @UC-003
  Scenario: UC-003 Nothing it names is in the project, so the selection stays
    When an agent selects "!9999"
    Then the agent is refused with "Nothing was selected, and the selection was left as it was."
    And the selection is "gh#41"

  @UC-004
  Scenario: UC-004 More than 32 references are refused whole
    When an agent selects 33 references
    Then the agent is refused with "At most 32 references can be selected at once, and this names 33. Nothing was selected; name fewer."
    And the selection is "gh#41"

  @UC-005
  Scenario: UC-005 An empty list clears the selection
    When an agent selects nothing
    Then nothing is selected
    And the agent is told "Asked the Issues & PRs list open on this project to clear the selection."

  @UC-006
  Scenario: UC-006 The person changes the agent's selection with a tick, as any other
    When an agent selects "!4916" and "!5723"
    And I tick "gh#42"
    Then the selection is "!4916", "!5723" and "gh#42"

  @UC-007
  Scenario: UC-007 The person clears it with the usual Clear selection
    When an agent selects "!4916" and "!5723"
    And I choose "Clear selection" in the selection menu
    Then nothing is selected

  @UC-008
  Scenario: UC-008 The person copies it as usual
    When an agent selects "!4916" and "!5723"
    And I copy the selection
    Then the copy holds "!4916" and "!5723" and nothing else

  @UC-009
  Scenario: UC-009 With no list open, the agent is told so
    Given Issues & PRs is closed
    When an agent selects "!4916"
    Then the agent is refused with "No Issues & PRs list is open on this project, so nothing was selected."
