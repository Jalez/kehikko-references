Feature: Review a change again

  @UC-037
  Scenario: UC-037 Explain a push after review independently of CI
    Given a push after approval and canceled CI
    When I read the change
    Then I see the reviewed commit, current head and canceled CI
    And I can compare the two commits
