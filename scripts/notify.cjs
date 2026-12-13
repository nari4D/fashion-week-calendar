const fs = require('node:fs');
module.exports = async ({github,context}) => {
  const title = 'Fashion calendar update needs attention';
  const marker = '<!-- oinari-calendar-health -->';
  const problems = [];
  let reportsFound = 0;
  for (const file of ['run-artifacts/report.json','run-artifacts/publication.json']) {
    if (!fs.existsSync(file)) continue;
    reportsFound++;
    const report = JSON.parse(fs.readFileSync(file,'utf8'));
    if (report.results) for(const item of report.results) if(!item.complete) problems.push(`${item.city}: official information could not be refreshed`);
    if (report.problems) problems.push(...report.problems);
  }
  if(!reportsFound)problems.push('No update or publication report was saved.');
  if(process.env.JOB_STATUS!=='success') problems.push('The automated workflow failed. Review the linked run.');
  const issues = await github.paginate(github.rest.issues.listForRepo,{...context.repo,state:'open',creator:'github-actions[bot]',per_page:100});
  const issue=issues.find(i=>!i.pull_request&&i.body?.includes(marker));
  if (!problems.length) {
    if(issue)await github.rest.issues.update({...context.repo,issue_number:issue.number,state:'closed'});
    return;
  }
  const unique=[...new Set(problems)];
  const run=`${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}`;
  const body=`${marker}\nOfficial event dates or press registration information need attention. Previous information is retained and the calendar labels entries that need a recheck.\n\n${unique.map(p=>'- '+p).join('\n')}\n\n[Workflow run](${run})\n\nThis issue is updated in place and closes when the checks pass.`;
  if(issue)await github.rest.issues.update({...context.repo,issue_number:issue.number,body});
  else await github.rest.issues.create({...context.repo,title,body,assignees:[context.repo.owner]});
};
