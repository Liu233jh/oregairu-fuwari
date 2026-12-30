import { h } from "hastscript";

/** Static repository reference. Live stars, forks and avatars stay on GitHub:
 * do not make the reader's page depend on API availability or rate limits. */
export function GithubCardComponent(properties, children) {
 if (Array.isArray(children) && children.length !== 0)
  return h("div", { class: "hidden" }, ['Invalid directive. ("github" directive must be leaf type "::github{repo=\"owner/repo\"}")']);
 const repo=properties.repo;
 if(typeof repo!=="string"||!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo))
  return h("div", { class: "hidden" }, 'Invalid repository. ("repo" attribute must be in the format "owner/repo")');
 const [owner,name]=repo.split("/");
 return h("a", { class:"card-github no-styling",href:`https://github.com/${repo}`,target:"_blank",rel:"noopener noreferrer" },[
  h("div",{class:"gc-titlebar"},[
   h("div",{class:"gc-titlebar-left"},[
    h("div",{class:"gc-owner"},[h("div",{class:"gc-user"},owner)]),
    h("div",{class:"gc-divider"},"/"),h("div",{class:"gc-repo"},name)
   ]),h("div",{class:"github-logo"})
  ]),
  h("div",{class:"gc-description"},"前往 GitHub 查看仓库、文档和实时项目数据 ↗")
 ]);
}
