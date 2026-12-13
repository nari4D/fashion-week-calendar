const fs = require('node:fs');
module.exports = async ({github,context,core}) => {
  const title = 'Automated fashion calendar update failed';
  const marker = '<!-- oinari-calendar-health -->';
  const problems = [], warnings = [];
  let reportsFound = 0;
  for (const file of ['run-artifacts/report.json','run-artifacts/publication.json']) {
    if (!fs.existsSync(file)) continue;
    reportsFound++;
    const report = JSON.parse(fs.readFileSync(file,'utf8'));
    if (report.problems) problems.push(...report.problems);
    if (report.warnings) warnings.push(...report.warnings);
  }
  if(!reportsFound)problems.push('No update or publication report was saved.');
  if(process.env.JOB_STATUS!=='success') problems.push('The automated workflow failed. Review the linked run.');
  if(core?.summary){
    await core.summary.addHeading('Calendar update and publication')
      .addRaw(problems.length?'The automated process needs repair.\n\n':'The automated process completed successfully.\n\n')
      .addRaw([...new Set(problems)].map(p=>'- '+p).join('\n')+'\n\n')
      .addHeading('Official information requiring review',2)
      .addRaw(warnings.length?[...new Set(warnings)].map(w=>'- '+w).join('\n'):'No unresolved official information was reported.')
      .write();
  }
  const issues = await github.paginate(github.rest.issues.listForRepo,{...context.repo,state:'open',creator:'github-actions[bot]',per_page:100});
  const issue=issues.find(i=>!i.pull_request&&i.body?.includes(marker));
  if (!problems.length) {
    if(issue)await github.rest.issues.update({...context.repo,issue_number:issue.number,state:'closed'});
    return;
  }
  const unique=[...new Set(problems)];
  const run=`${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}`;
  const body=`${marker}\nThe automated calendar update or publication check failed. Unavailable individual event information is recorded separately in the workflow summary and does not trigger this issue.\n\n${unique.map(p=>'- '+p).join('\n')}\n\n[Workflow run](${run})\n\nThis issue is updated in place and closes when the automated checks pass.`;
  if(issue)await github.rest.issues.update({...context.repo,issue_number:issue.number,body,title});
  else await github.rest.issues.create({...context.repo,title,body,assignees:[context.repo.owner]});
};
